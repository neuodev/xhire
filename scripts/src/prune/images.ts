/**
 * Reports which engine builds and voice agent images can go, so they stop piling up in Cloudflare's
 * registry and in the code; it deletes nothing itself (lib/prune.ts says how each is decided):
 *
 *   pnpm scripts prune:images
 *
 * It reads production, not only this checkout: what the containers Worker's applications run
 * (`wrangler containers list`), what the registry holds (`wrangler containers images list`), and
 * each engine build's status in Temporal, with the containers Worker's Temporal key from the vault
 * (VAULT_TOKEN, the shell's or the root .env's, pulling production). Then it prints, for each build
 * and tag, what to do and why, and the images the next release deletes:
 *
 *   engine
 *     v1  remove from code  drained: drop its containers and classes, then release
 *     v3  keep              the build this checkout releases
 *   agents
 *     1.0.0  delete images  nothing runs or ships it
 *     1.1.0  keep           production runs it
 *
 *   deletable now (the next release deletes these, and any its deploy frees)
 *     agents:1.0.0
 *
 * Every release deletes those images itself, once it has deployed the containers Worker
 * (release/prune.ts, the same plan), so a build removed from the code leaves the registry with the
 * release that stops running it, and no image piles up between releases.
 *
 * A build to remove from the code drops, in containers/: its two containers and bindings in
 * wrangler.jsonc (both the top level's and env.local's), with a migration deleting its classes; its
 * classes in src/container.ts, their exports and containerBindings rows in src/index.ts, its Env
 * bindings in src/types.ts, and its rows in vitest.config.ts and the tests. engine/build.json keeps
 * it, as its history.
 */
import { listImagesToDelete, type PruneStep } from "@/lib/prune";
import { printSection } from "@/release/command";
import { pullContainersSettings } from "@/release/containers";
import { readPrunePlan } from "@/release/prune";
import { findVault } from "@/release/vault";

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

/** The plan, from production's settings' Temporal key, and the images it deletes. */
const settings = await pullContainersSettings(findVault());
const plan = await readPrunePlan(settings.TEMPORAL_API_KEY);
const images = listImagesToDelete(plan);

/** Each section's lines, printed under its heading: a build or tag each, then the images. */
printSection("Engine");
console.log(plan.engine.map(formatStep).join("\n"));
printSection("Agents");
console.log(plan.agents.map(formatStep).join("\n"));
printSection("Deletable now (the next release deletes these, and any its deploy frees)");
if (images.length === 0) console.log("  nothing");
else console.log(images.map((image) => `  ${image.name}:${image.tag}`).join("\n"));
