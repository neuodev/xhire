/**
 * Releases xhire to production from this machine: the containers Worker and the images it runs,
 * then web, then checks every service answers. The VPS (Temporal, LiveKit, Redis) is not deployed
 * here: `pnpm infra plan` and `pnpm infra apply` do that, apart, and first when it changes.
 *
 * It releases both deployments at once, main (xhire.net) and preview (p.xhire.net), as they are
 * one: the same Workers, containers and settings, the vault's production ones. Only their
 * databases differ, which web's release migrates both of (@xhire/common, DATABASE_BY_DEPLOYMENT).
 *
 *   pnpm scripts release
 *
 *   1. Vault: pulls production's settings for the containers Worker (release/containers.ts) and
 *      for web (web's own release, with --check), and stops on any missing, empty or filed as the
 *      wrong kind, before anything is built or deployed. VAULT_TOKEN, the shell's or the root
 *      .env's, must pull production.
 *   2. Checks: lints the repository, then typechecks every workspace and tests all but agents
 *      (UNTESTED_WORKSPACES).
 *   3. Images: builds and pushes each image containers/wrangler.jsonc runs that Cloudflare's
 *      registry lacks; a tag already there is never pushed again (release/images.ts).
 *   4. Containers: deploys the containers Worker (Cloudflare's) with its secrets, and deletes those
 *      the vault no longer has.
 *   5. Temporal Workers: registers the engine's Worker Deployment Versions (Temporal's, nothing to
 *      do with Cloudflare Workers) at engine/package.json's version, so Temporal's Worker Controller
 *      starts their containers, waits for each to poll, and makes each current (release/temporal.ts).
 *   6. Unused images: deletes from the registry what `pnpm scripts prune:images` would list to
 *      delete (release/prune.ts): an engine build taken out of wrangler.jsonc, drained in Temporal
 *      and no longer deployed, and a voice agent tag nothing runs or ships. A build still deployed
 *      or still draining is kept, so this never deletes an image a container runs.
 *   7. Web: `pnpm web release` (web/scripts/deploy.ts): both databases' migrations, build, deploy,
 *      secrets.
 *   8. Health: web on both deployments, the containers Worker, Temporal, LiveKit and Redis each
 *      answer (release/health.ts).
 *
 * It stops at the first step that fails, saying why; what earlier steps deployed stays deployed.
 * Wrangler deploys as this machine's login (`wrangler login`), but for web, whose release signs in
 * with the vault's CLOUDFLARE_API_TOKEN; Docker must be running when an image is to be built.
 */

import { ROOT } from "@/lib/root";
import { printSection, runRequiredCommand } from "@/release/command";
import { deployContainers, pullContainersSettings } from "@/release/containers";
import { checkHealth } from "@/release/health";
import { pushMissingImages } from "@/release/images";
import { deleteUnusedImages } from "@/release/prune";
import { registerEngineVersions } from "@/release/temporal";
import { findVault } from "@/release/vault";
import { checkWebSettings, deployWeb } from "@/release/web";

/**
 * The workspaces whose tests a release does not run yet, only their typecheck: agents' never met
 * its coverage (main.ts has no test), and stays here only until its unit and integration reports
 * reach 100%, when it is taken out.
 */
const UNTESTED_WORKSPACES = ["@xhire/agents"];

printSection("Vault");
const containers = await pullContainersSettings(findVault());
checkWebSettings();

printSection("Checks");
runChecks();

printSection("Images");
pushMissingImages();

printSection("Containers");
deployContainers(containers);

printSection("Temporal Workers");
await registerEngineVersions(containers.TEMPORAL_API_KEY);

printSection("Unused images");
await deleteUnusedImages(containers.TEMPORAL_API_KEY);

printSection("Web");
deployWeb();

printSection("Health");
await checkHealth(containers);
console.log("\nreleased");

/**
 * Lints the repository, then typechecks every workspace and tests every one but those in
 * UNTESTED_WORKSPACES, in one turbo run, so web's own release finds its typecheck and tests cached.
 *   UNTESTED_WORKSPACES ["@xhire/agents"]
 *   → pnpm turbo run typecheck test --filter=!@xhire/agents, then pnpm turbo run typecheck
 *     --filter=@xhire/agents
 */
function runChecks(): void {
	runRequiredCommand({ command: ["pnpm", "lint"], cwd: ROOT });
	const skipped = UNTESTED_WORKSPACES.map((name) => `--filter=!${name}`);
	runRequiredCommand({
		command: ["pnpm", "turbo", "run", "typecheck", "test", ...skipped],
		cwd: ROOT,
	});
	const typechecked = UNTESTED_WORKSPACES.map((name) => `--filter=${name}`);
	runRequiredCommand({ command: ["pnpm", "turbo", "run", "typecheck", ...typechecked], cwd: ROOT });
}
