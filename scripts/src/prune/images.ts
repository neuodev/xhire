/**
 * Reports which engine builds and voice agent images can go, so they stop piling up in Cloudflare's
 * registry and in the code; it deletes nothing (lib/prune.ts says how each is decided):
 *
 *   pnpm scripts prune:images
 *
 * It reads production, not only this checkout: what the containers Worker's applications run
 * (`wrangler containers list`), what the registry holds (`wrangler containers images list`), and
 * each engine build's status in Temporal, with the containers Worker's Temporal key from the vault
 * (VAULT_TOKEN, the shell's or the root .env's, pulling production). Then it prints, for each build
 * and tag, what to do and why, and the commands for what it can delete:
 *
 *   engine
 *     v1  delete images   drained, out of the code, and no longer deployed
 *     v2  keep            Temporal still runs it: engine-main draining
 *     v3  keep            the build this checkout releases
 *   agents
 *     1.0.0  keep         production runs it
 *
 *   to delete (from containers/):
 *     pnpm exec wrangler containers images delete engine-main:v1
 *
 * A build to remove from the code drops, in containers/: its two containers and bindings in
 * wrangler.jsonc (both the top level's and env.local's), with a migration deleting its classes; its
 * classes in src/container.ts, their exports and containerBindings rows in src/index.ts, its Env
 * bindings in src/types.ts, and its rows in vitest.config.ts and the tests. engine/build.json keeps
 * it, as its history.
 */
import { filter, flatMap, map, pipe } from "remeda";

import { listEngineBuilds, type PruneStep, planPrune } from "@/lib/prune";
import { printSection } from "@/release/command";
import { pullContainersSettings } from "@/release/containers";
import {
	listProductionImages,
	listRegistryImages,
	listWranglerImages,
	readEngineBuild,
} from "@/release/images";
import { findVault } from "@/release/vault";
import { readVersionStatuses } from "@/release/workers";

/** What each step's action reads as in the report. */
const LABEL_BY_ACTION: Record<PruneStep["action"], string> = {
	keep: "keep",
	"remove-from-code": "remove from code",
	"delete-images": "delete images",
};

/** One step as a line of the report: "  v1  delete images  drained, …". */
function formatStep(step: PruneStep): string {
	return `  ${step.version}  ${LABEL_BY_ACTION[step.action]}  ${step.reason}`;
}

/**
 * The command deleting each image of the steps that delete images, run from containers/:
 *   v1 deleting engine-main:v1 → "  pnpm exec wrangler containers images delete engine-main:v1"
 */
function listDeleteCommands(steps: readonly PruneStep[]): string[] {
	return pipe(
		steps,
		filter((step) => step.action === "delete-images"),
		flatMap((step) => step.images),
		map((image) => `  pnpm exec wrangler containers images delete ${image.name}:${image.tag}`),
	);
}

/** Our images, from where each list is read: the next release, production, and the registry. */
const images = {
	wrangler: listWranglerImages(),
	production: listProductionImages(),
	registry: listRegistryImages(),
};
const latest = readEngineBuild();

/** Every engine build anywhere, each one's status read from Temporal. */
const builds = listEngineBuilds(images);
const settings = await pullContainersSettings(findVault());
const statusByVersion = await readVersionStatuses({ apiKey: settings.TEMPORAL_API_KEY, builds });

const plan = planPrune({ latest, images, statusByVersion });

/** Each section's lines, printed under its heading: a build or tag each, then the commands. */
const commands = listDeleteCommands([...plan.engine, ...plan.agents]);
printSection("Engine");
console.log(plan.engine.map(formatStep).join("\n"));
printSection("Agents");
console.log(plan.agents.map(formatStep).join("\n"));
printSection("To delete, from containers/");
if (commands.length === 0) console.log("  nothing");
else console.log(commands.join("\n"));
