/**
 * Our container images, built and pushed to Cloudflare's registry when the containers Worker runs
 * a tag the registry lacks (lib/images.ts): the engine's two, at engine/build.json's `latest`, and
 * the voice agent's, at agents/package.json's version. A tag already there is never pushed again.
 *
 * Each image is built and pushed on its own, by its Dockerfile's stage, rather than through
 * `pnpm engine image:push`, which pushes both of the engine's: with only one of them missing, that
 * would replace the other's tag with a new build.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { CLOUDFLARE } from "@xhire/common";
import { unstable_readConfig } from "wrangler";
import { z } from "zod";

import {
	buildReference,
	type Image,
	parseImageReference,
	planImages,
	type Repository,
	RepositorySchema,
} from "@/lib/images";
import { ROOT } from "@/lib/root";
import {
	readCommandOutput,
	runQuietly,
	runRequiredCommand,
	stopRelease,
	WRANGLER,
} from "@/release/command";

/** The containers workspace, whose Worker runs the images, and whose wrangler pushes them. */
const CONTAINERS = path.join(ROOT, "containers");

/** The platform Cloudflare's containers run on, whatever this machine is. */
const PLATFORM = "linux/amd64";

/**
 * engine/build.json: the builds of the engine, and the one its image is tagged with now:
 * { "latest": "v1", "builds": [{ "date": "2026-10-02", "desc": "…", "buildId": "v1" }] }.
 */
const EngineBuildsSchema = z.strictObject({
	latest: z.string().min(1),
	builds: z.array(
		z.strictObject({ date: z.string(), desc: z.string(), buildId: z.string().min(1) }),
	),
});

/** agents/package.json's version, its image's tag: "1.0.0". Loose: a manifest holds much more. */
const ManifestSchema = z.looseObject({ version: z.string().min(1) });

/** The containers in containers/wrangler.jsonc, each with its image. Loose: each says more. */
const ContainersSchema = z.array(z.looseObject({ image: z.string() }));

/** How one of our images is built: its Dockerfile, from the repository's root, and its stage. */
type Build = Image & { dockerfile: string; target: string };

/** Builds and pushes every image the containers Worker runs that the registry lacks. */
export function pushMissingImages(): void {
	const builds = listBuilds();
	const plan = planImages({
		running: listWranglerImages(),
		registry: listRegistryImages(),
		built: builds,
	});
	if (plan.problems.length > 0) stopRelease(plan.problems.join("\n"));
	if (plan.push.length === 0) {
		console.log("every image is in the registry already");
		return;
	}
	const dockerRunning = runQuietly({ command: ["docker", "info"], cwd: ROOT });
	if (!dockerRunning) stopRelease("Docker is not running");

	/**
	 * One image after another, as each build runs to its end before the next, so each one's output
	 * stays together.
	 */
	plan.push.forEach((image) => {
		const build = builds.find((each) => each.name === image.name && each.tag === image.tag);
		if (build === undefined) stopRelease(`no build of ${image.name}:${image.tag}`);
		buildAndPushImage(build);
	});
}

/**
 * The images this checkout builds, each at the tag it gives it:
 *   engine/build.json latest v1, agents/package.json 1.0.0
 *   → engine-main:v1 and engine-media:v1 (engine/Dockerfile's stages), agents:1.0.0
 */
function listBuilds(): Build[] {
	const engine = readEngineBuild();
	const agents = ManifestSchema.parse(readJson("agents/package.json")).version;
	return [
		{ name: "engine-main", tag: engine, dockerfile: "engine/Dockerfile", target: "engine-main" },
		{ name: "engine-media", tag: engine, dockerfile: "engine/Dockerfile", target: "engine-media" },
		{ name: "agents", tag: agents, dockerfile: "agents/Dockerfile", target: "agents" },
	];
}

/** The engine's build this checkout makes, its images' tag: engine/build.json's `latest`, "v1". */
export function readEngineBuild(): string {
	return EngineBuildsSchema.parse(readJson("engine/build.json")).latest;
}

/** Our images containers/wrangler.jsonc runs; a public one (Egress's) is not ours to build. */
export function listWranglerImages(): Image[] {
	const config = unstable_readConfig(
		{ config: path.join(CONTAINERS, "wrangler.jsonc") },
		{ hideWarnings: true },
	);
	const containers = ContainersSchema.parse(config.containers);
	return containers.flatMap((container) => {
		const image = parseImageReference(container.image, CLOUDFLARE.account);
		if (image === null) return [];
		return [image];
	});
}

/** What the registry holds, as `wrangler containers images list --json` prints it. */
export function listRegistryImages(): Repository[] {
	const printed = readCommandOutput({
		command: [WRANGLER, "containers", "images", "list", "--json"],
		cwd: CONTAINERS,
	});
	return z.array(RepositorySchema).parse(JSON.parse(printed));
}

/**
 * Our images production's container applications run now, as `wrangler containers list --json`
 * prints them, each with its image; a public one (Egress's) is not ours:
 *   [{ "name": "engine-main-v2", "image": "registry.cloudflare.com/71ff…/engine-main:v2", … }]
 *   → [engine-main:v2]
 */
export function listProductionImages(): Image[] {
	const printed = readCommandOutput({
		command: [WRANGLER, "containers", "list", "--json"],
		cwd: CONTAINERS,
	});
	const applications = ContainersSchema.parse(JSON.parse(printed));
	return applications.flatMap((application) => {
		const image = parseImageReference(application.image, CLOUDFLARE.account);
		if (image === null) return [];
		return [image];
	});
}

/**
 * Builds the image from the repository's root, for Cloudflare's platform, then pushes it:
 *   docker build --platform linux/amd64 --provenance=false -f engine/Dockerfile
 *     --target engine-media -t registry.cloudflare.com/71ff…/engine-media:v1 .
 *   wrangler containers push registry.cloudflare.com/71ff…/engine-media:v1
 *
 * Without provenance: Docker's attestation would make the image an index pointing at it, which
 * Cloudflare's registry refuses ("blob unknown to registry"); without, it is one plain manifest.
 */
function buildAndPushImage(build: Build): void {
	const reference = buildReference(build, CLOUDFLARE.account);
	console.log(`building ${reference}`);
	runRequiredCommand({
		command: [
			"docker",
			"build",
			"--platform",
			PLATFORM,
			"--provenance=false",
			"-f",
			build.dockerfile,
			"--target",
			build.target,
			"-t",
			reference,
			".",
		],
		cwd: ROOT,
	});
	runRequiredCommand({ command: [WRANGLER, "containers", "push", reference], cwd: CONTAINERS });
}

/** A JSON file of the repository, parsed: "engine/build.json" → { latest: "v1", builds: […] }. */
function readJson(file: string): unknown {
	return JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));
}
