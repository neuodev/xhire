/**
 * What production's images are no longer needed for, read live, and deleting them from Cloudflare's
 * registry (lib/prune.ts decides): `pnpm scripts prune:images` prints the plan, and each release
 * deletes what it plans once it has deployed the containers Worker, so an image taken out of
 * containers/wrangler.jsonc leaves the registry with the release that stops running it.
 *
 *   wrangler.jsonc v3 and v4, production v3 and v4 (deployed), v1 and v2 drained in Temporal,
 *   registry v1, v2, v3, v4
 *   → deletes engine-main:v1, engine-media:v1, engine-main:v2, engine-media:v2
 */
import path from "node:path";

import type { Image } from "@/lib/images";
import { listEngineBuilds, listImagesToDelete, type PrunePlan, planPrune } from "@/lib/prune";
import { ROOT } from "@/lib/root";
import { runRequiredCommand, WRANGLER } from "@/release/command";
import {
	listProductionImages,
	listRegistryImages,
	listWranglerImages,
	readEngineBuild,
} from "@/release/images";
import { readVersionStatuses } from "@/release/temporal";

/** The containers workspace, whose wrangler deletes the registry's images. */
const CONTAINERS = path.join(ROOT, "containers");

/**
 * The plan for every engine build and voice agent tag, from where each is read now: this
 * checkout's wrangler.jsonc and engine/package.json, production's container applications, the
 * registry, and Temporal's status of each engine build, with the containers Worker's Temporal key.
 */
export async function readPrunePlan(temporalApiKey: string): Promise<PrunePlan> {
	const images = {
		wrangler: listWranglerImages(),
		production: listProductionImages(),
		registry: listRegistryImages(),
	};
	const statusByVersion = await readVersionStatuses({
		apiKey: temporalApiKey,
		builds: listEngineBuilds(images),
	});
	return planPrune({ latest: readEngineBuild(), images, statusByVersion });
}

/**
 * Deletes from the registry every image the plan no longer needs (listImagesToDelete): engine
 * builds drained, out of the code and no longer deployed, and voice agent tags nothing runs or
 * ships. Run after the release deploys the containers Worker, so production no longer names them.
 * Stops the release when a delete fails.
 *   engine-main:v1 → wrangler containers images delete engine-main:v1, from containers/
 */
export async function deleteUnusedImages(temporalApiKey: string): Promise<void> {
	const plan = await readPrunePlan(temporalApiKey);
	const images = listImagesToDelete(plan);
	if (images.length === 0) {
		console.log("nothing to delete");
		return;
	}
	images.forEach(deleteImage);
}

/**
 * Deletes one image from the registry, without wrangler's confirmation: running the release is the
 * decision.
 *   engine-main:v1 → wrangler containers images delete engine-main:v1 --skip-confirmation
 */
function deleteImage(image: Image): void {
	runRequiredCommand({
		command: [
			WRANGLER,
			"containers",
			"images",
			"delete",
			`${image.name}:${image.tag}`,
			"--skip-confirmation",
		],
		cwd: CONTAINERS,
	});
}
