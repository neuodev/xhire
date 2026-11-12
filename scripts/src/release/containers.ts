/**
 * The containers Worker (xhire-containers) in production: its secrets from our vault, production's
 * for the containers workspace, and nowhere else. It hands each of its containers what it needs:
 * the engine's, the voice agent's and Egress's secrets are all this Worker's (containers/src/types.ts).
 *
 * Its images are never built here: wrangler.jsonc names registry tags, which the images step has
 * pushed by then (release/images.ts), so the deploy only uploads the Worker.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { safe } from "@xhire/common";
import type { VaultKind } from "@xhire/db/schemas";
import { z } from "zod";

import { ROOT } from "@/lib/root";
import {
	readCommandOutput,
	runCommand,
	runRequiredCommand,
	stopRelease,
	UNATTENDED,
	WRANGLER,
} from "@/release/command";
import { pullSettings, type Source } from "@/release/vault";

/** The containers workspace, which wrangler deploys from. */
const CONTAINERS = path.join(ROOT, "containers");

/** The vault's workspace the Worker's secrets are filed under. */
const WORKSPACE = "containers";

/**
 * Every setting the Worker runs with, by name, each a secret, as the Worker has no variables:
 *   WORKER_CONTROLLER_TOKEN  what Temporal's Worker Controller presents to wake the engine
 *   EGRESS_TOKEN             what our voice agent presents to POST /egress
 *   TEMPORAL_API_KEY, CLOUDFLARE_API_TOKEN, ANTHROPIC_API_KEY
 *                            the engine's and the voice agent's
 *   APIFY_TOKEN, GITHUB_TOKEN, CLERK_SECRET_KEY, STREAM_SECRET
 *                            the engine's alone
 *   ELEVEN_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, VERTEX_API_KEY, AI_GATEWAY_TOKEN
 *                            the voice agent's alone
 *   LIVEKIT_API_KEY, LIVEKIT_API_SECRET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *                            Egress's, the engine's and the voice agent's
 *   REDIS_PASSWORD           Egress's and the engine's
 */
const KIND_BY_SETTING: Record<string, VaultKind> = {
	WORKER_CONTROLLER_TOKEN: "secret",
	EGRESS_TOKEN: "secret",
	TEMPORAL_API_KEY: "secret",
	CLOUDFLARE_API_TOKEN: "secret",
	ANTHROPIC_API_KEY: "secret",
	APIFY_TOKEN: "secret",
	GITHUB_TOKEN: "secret",
	CLERK_SECRET_KEY: "secret",
	STREAM_SECRET: "secret",
	ELEVEN_API_KEY: "secret",
	OPENAI_API_KEY: "secret",
	GEMINI_API_KEY: "secret",
	VERTEX_API_KEY: "secret",
	AI_GATEWAY_TOKEN: "secret",
	LIVEKIT_API_KEY: "secret",
	LIVEKIT_API_SECRET: "secret",
	R2_ACCESS_KEY_ID: "secret",
	R2_SECRET_ACCESS_KEY: "secret",
	REDIS_PASSWORD: "secret",
};

/**
 * Production's values, once present and filled (release/vault.ts): Clerk's key must be the
 * production instance's, as a development key would be the vault's mistake.
 *   CLERK_SECRET_KEY=sk_test_… → stops: "must be the production instance's key"
 *   CLERK_SECRET_KEY=sk_live_… → goes
 */
const SettingsSchema = z.strictObject({
	WORKER_CONTROLLER_TOKEN: z.string(),
	EGRESS_TOKEN: z.string(),
	TEMPORAL_API_KEY: z.string(),
	CLOUDFLARE_API_TOKEN: z.string(),
	ANTHROPIC_API_KEY: z.string(),
	APIFY_TOKEN: z.string(),
	GITHUB_TOKEN: z.string(),
	CLERK_SECRET_KEY: z
		.string()
		.startsWith("sk_live_", "must be the production instance's key (sk_live_…)"),
	STREAM_SECRET: z.string(),
	ELEVEN_API_KEY: z.string(),
	OPENAI_API_KEY: z.string(),
	GEMINI_API_KEY: z.string(),
	VERTEX_API_KEY: z.string(),
	AI_GATEWAY_TOKEN: z.string(),
	LIVEKIT_API_KEY: z.string(),
	LIVEKIT_API_SECRET: z.string(),
	R2_ACCESS_KEY_ID: z.string(),
	R2_SECRET_ACCESS_KEY: z.string(),
	REDIS_PASSWORD: z.string(),
});

/** The Worker's secrets, checked. */
export type ContainersSettings = z.infer<typeof SettingsSchema>;

/** One of the Worker's secrets, as `wrangler secret list` prints them. */
const WorkerSecretSchema = z.strictObject({ name: z.string(), type: z.string() });

/** The secrets file is readable by its owner only. */
const PRIVATE = 0o600;

/** The Worker's production secrets, pulled and checked; stops naming every problem. */
export async function pullContainersSettings(source: Source): Promise<ContainersSettings> {
	const values = await pullSettings({
		source,
		workspace: WORKSPACE,
		kindBySetting: KIND_BY_SETTING,
	});
	const parsed = SettingsSchema.safeParse(values);
	if (!parsed.success) stopRelease(`${WORKSPACE}'s settings:\n${z.prettifyError(parsed.error)}`);
	return parsed.data;
}

/**
 * Deploys the Worker with its secrets in one version, so no container starts without a value it
 * reads, then deletes the secrets the vault no longer gives it, so the Worker holds exactly the
 * vault's. The first deploy creates the Worker, so its secrets are listed only after it.
 *   Worker: EGRESS_TOKEN, OLD_KEY; vault: EGRESS_TOKEN, … → OLD_KEY deleted
 */
export function deployContainers(settings: ContainersSettings): void {
	deployWithSecrets(settings);
	const stale = listWorkerSecrets().filter((name) => !(name in KIND_BY_SETTING));

	/** One after another, as each command runs to its end before the next: they change one Worker. */
	stale.forEach((name) => {
		runRequiredCommand({
			command: [WRANGLER, "secret", "delete", name],
			cwd: CONTAINERS,
			env: UNATTENDED,
		});
	});
}

/**
 * `wrangler deploy --secrets-file`, the secrets in a file only this user can read, removed once the
 * deploy is done, whether it succeeded or not, before the release stops on a failure.
 */
function deployWithSecrets(settings: ContainersSettings): void {
	const folder = mkdtempSync(path.join(tmpdir(), "xhire-release-"));
	const file = path.join(folder, "secrets.json");
	writeFileSync(file, JSON.stringify(settings), { mode: PRIVATE });
	const deployed = runCommand({
		command: [WRANGLER, "deploy", "--secrets-file", file],
		cwd: CONTAINERS,
	});
	rmSync(folder, { recursive: true, force: true });
	if (!deployed) stopRelease("wrangler deploy of the containers Worker failed");
}

/** The names of the Worker's secrets now, as `wrangler secret list` prints them. */
function listWorkerSecrets(): string[] {
	const printed = readCommandOutput({ command: [WRANGLER, "secret", "list"], cwd: CONTAINERS });
	const parsed = safe(() => z.array(WorkerSecretSchema).parse(JSON.parse(printed)));
	if (parsed.errored())
		stopRelease(`wrangler secret list printed something else: ${parsed.error().message}`);
	return parsed.unwrap().map((secret) => secret.name);
}
