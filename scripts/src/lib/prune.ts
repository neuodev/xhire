/**
 * Which of our engine builds and voice agent images are no longer needed, so they stop piling up in
 * Cloudflare's registry and in the code (containers/wrangler.jsonc and the containers Worker's
 * classes). It only plans; `pnpm scripts prune:images` (prune/images.ts) gathers what it reads and
 * prints it.
 *
 * An engine build stays while anything may still run it: it is the checkout's latest, or Temporal
 * still routes to it or has open workflows pinned to it, on either of its deployments (engine-main,
 * engine-media). A build drained on both, or never used, goes: from the code first, while the code
 * still has it; then its images, once production no longer runs them, as deleting an image a
 * running container class names would break it.
 *
 *   latest v3; v2 draining on engine-main; v1 drained on both, not in the code, not deployed
 *   → keep v3 (latest), keep v2 (draining), delete engine-main:v1 and engine-media:v1
 *
 * A voice agent tag stays while production runs it or the code ships it; any other goes:
 *   production runs agents:1.0.0, the code ships 1.1.0, the registry has 0.9.0, 1.0.0, 1.1.0
 *   → delete agents:0.9.0
 */
import { filter, flatMap, map, pipe, unique } from "remeda";

import type { Image, Repository } from "@/lib/images";

/** The engine's Worker Deployments, each of which runs every build: their images' names too. */
export const ENGINE_DEPLOYMENTS = ["engine-main", "engine-media"] as const;

/** An engine Worker Deployment: engine-main or engine-media. */
export type EngineDeployment = (typeof ENGINE_DEPLOYMENTS)[number];

/** The voice agent's image's name in the registry. */
export const AGENTS_IMAGE = "agents";

/**
 * A Worker Deployment Version's status in Temporal, as the release reads it (release/temporal.ts),
 * and `missing` for a version Temporal has no record of:
 *   current, ramping   new workflows go to it
 *   draining           open workflows are pinned to it
 *   drained            no open workflow uses it; only queries of closed ones might
 *   inactive           no workflow has used it
 *   created            registered, but no worker has polled it yet
 *   unspecified        Temporal did not say
 */
export const VERSION_STATUSES = [
	"current",
	"ramping",
	"draining",
	"drained",
	"inactive",
	"created",
	"unspecified",
	"missing",
] as const;

/** A Worker Deployment Version's status (VERSION_STATUSES). */
export type VersionStatus = (typeof VERSION_STATUSES)[number];

/** The statuses whose version nothing runs any more, so it may go. */
const RETIRED: readonly VersionStatus[] = ["drained", "inactive", "missing"];

/**
 * Our images and builds, everywhere they are: this checkout's, production's, the registry's, and
 * Temporal's view of each build; the plan is made from it.
 */
export type Inventory = {
	/** engine/package.json's version: the build this checkout releases. */
	latest: string;
	/** Our images (a public one, Egress's, is left out), by where each list is read from. */
	images: ImageSources;
	/**
	 * Each engine build's status on each deployment, by `<deployment>:<build>`:
	 * { "engine-main:v2": "draining", "engine-media:v2": "drained" }. One not in it counts as
	 * `unspecified`, which keeps its build.
	 */
	statusByVersion: Readonly<Record<string, VersionStatus>>;
};

/** What is to be done with one engine build or voice agent tag, and why. */
export type PruneStep = {
	/** The engine build (v1) or the voice agent's tag (1.0.0). */
	version: string;
	/** keep it; remove it from the code; delete its images from the registry. */
	action: "keep" | "remove-from-code" | "delete-images";
	/** Why, in a line. */
	reason: string;
	/** Its images in the registry, which a delete-images step deletes. */
	images: Image[];
};

/** What to do with every engine build and voice agent tag known anywhere. */
export type PrunePlan = { engine: PruneStep[]; agents: PruneStep[] };

/** Whether `list` has the image: engine-main:v1 in [engine-main:v1, agents:1.0.0] → true. */
function hasImage(list: readonly Image[], image: Image): boolean {
	return list.some((each) => each.name === image.name && each.tag === image.tag);
}

/**
 * Our images, by where each list is read from: the next release's, production's, and the
 * registry's.
 */
export type ImageSources = {
	/** The images containers/wrangler.jsonc names: what the next release runs. */
	wrangler: readonly Image[];
	/** The images production's container applications run now (`wrangler containers list`). */
	production: readonly Image[];
	/** What Cloudflare's registry holds, by repository (`wrangler containers images list`). */
	registry: readonly Repository[];
};

/**
 * The tags of the images named `names` anywhere: in containers/wrangler.jsonc, in production, or in
 * the registry, each once:
 *   ["engine-main", "engine-media"] → ["v1", "v2", "v3"]
 */
function listTags(images: ImageSources, names: readonly string[]): string[] {
	const fromImages = pipe(
		[...images.wrangler, ...images.production],
		filter((image) => names.includes(image.name)),
		map((image) => image.tag),
	);
	const fromRegistry = pipe(
		images.registry,
		filter((repository) => names.includes(repository.name)),
		flatMap((repository) => repository.tags),
	);
	return unique([...fromImages, ...fromRegistry]);
}

/**
 * The images named `names` at `tag` the registry holds:
 *   v1, ["engine-main", "engine-media"], registry with engine-main:v1 alone → [engine-main:v1]
 */
function listRegistryImages(inventory: Inventory, names: readonly string[], tag: string): Image[] {
	return pipe(
		inventory.images.registry,
		filter((repository) => names.includes(repository.name) && repository.tags.includes(tag)),
		map((repository) => ({ name: repository.name, tag })),
	);
}

/**
 * A deployment's version's status, `unspecified` when Temporal's was not read, which keeps it:
 *   engine-main, v2, { "engine-main:v2": "draining" } → draining
 *   engine-media, v2, { "engine-main:v2": "draining" } → unspecified
 */
function readStatus(
	inventory: Inventory,
	deployment: EngineDeployment,
	build: string,
): VersionStatus {
	const status = inventory.statusByVersion[`${deployment}:${build}`];
	if (status === undefined) return "unspecified";
	return status;
}

/**
 * The deployments of a build that something still runs, each with its status:
 *   v2, { "engine-main:v2": "draining", "engine-media:v2": "drained" } → ["engine-main draining"]
 *   v1, nothing known                                                  → ["engine-main unspecified", …]
 */
function listBusyDeployments(inventory: Inventory, build: string): string[] {
	return pipe(
		ENGINE_DEPLOYMENTS,
		map((deployment) => ({ deployment, status: readStatus(inventory, deployment, build) })),
		filter(({ status }) => !RETIRED.includes(status)),
		map(({ deployment, status }) => `${deployment} ${status}`),
	);
}

/** What to do with one engine build (the rules above). */
function planEngineBuild(inventory: Inventory, build: string): PruneStep {
	const images = listRegistryImages(inventory, ENGINE_DEPLOYMENTS, build);
	const step = (action: PruneStep["action"], reason: string): PruneStep => ({
		version: build,
		action,
		reason,
		images,
	});
	if (build === inventory.latest) return step("keep", "the build this checkout releases");
	const busy = listBusyDeployments(inventory, build);
	if (busy.length > 0) return step("keep", `Temporal still runs it: ${busy.join(", ")}`);
	const inWrangler = ENGINE_DEPLOYMENTS.some((name) =>
		hasImage(inventory.images.wrangler, { name, tag: build }),
	);
	if (inWrangler)
		return step("remove-from-code", "drained: drop its containers and classes, then release");
	const inProduction = ENGINE_DEPLOYMENTS.some((name) =>
		hasImage(inventory.images.production, { name, tag: build }),
	);
	if (inProduction)
		return step("keep", "drained and out of the code, but production runs it until the release");
	return step("delete-images", "drained, out of the code, and no longer deployed");
}

/** What to do with one voice agent tag (the rules above). */
function planAgentsTag(inventory: Inventory, tag: string): PruneStep {
	const image = { name: AGENTS_IMAGE, tag };
	const images = listRegistryImages(inventory, [AGENTS_IMAGE], tag);
	if (hasImage(inventory.images.production, image))
		return { version: tag, action: "keep", reason: "production runs it", images };
	if (hasImage(inventory.images.wrangler, image))
		return { version: tag, action: "keep", reason: "the next release ships it", images };
	return { version: tag, action: "delete-images", reason: "nothing runs or ships it", images };
}

/**
 * Every engine build anywhere, whose status Temporal is asked for:
 *   wrangler v2 and v3, production v2, registry v1 and v2 → ["v1", "v2", "v3"]
 */
export function listEngineBuilds(images: ImageSources): string[] {
	return listTags(images, ENGINE_DEPLOYMENTS).sort();
}

/**
 * The images the plan deletes from the registry: every image of its delete-images steps, engine
 * builds' first, then the voice agent's:
 *   v1 delete-images [engine-main:v1, engine-media:v1], v3 keep, agents 1.0.0 delete-images
 *   → [engine-main:v1, engine-media:v1, agents:1.0.0]
 */
export function listImagesToDelete(plan: PrunePlan): Image[] {
	return pipe(
		[...plan.engine, ...plan.agents],
		filter((step) => step.action === "delete-images"),
		flatMap((step) => step.images),
	);
}

/** What to do with every engine build and voice agent tag known anywhere, in tag order. */
export function planPrune(inventory: Inventory): PrunePlan {
	return {
		engine: map(listEngineBuilds(inventory.images), (build) => planEngineBuild(inventory, build)),
		agents: map(listTags(inventory.images, [AGENTS_IMAGE]).sort(), (tag) =>
			planAgentsTag(inventory, tag),
		),
	};
}
