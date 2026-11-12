/**
 * Worker Versioning: Temporal pins each workflow to the build that started it. The
 * deployments are fixed; the build is build.json's `latest`, baked into the image, so the
 * image and the containers Worker's container classes for it (containers/wrangler.jsonc) always
 * agree.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";

/** The Worker Deployment of the main worker, running the workflows (worker.ts). */
export const MAIN_DEPLOYMENT_NAME = "engine-main";

/** The Worker Deployment of the engine-media worker, which renders video (media.ts). */
export const MEDIA_DEPLOYMENT_NAME = "engine-media";

/** build.json: the build to run, and the history of releases. */
const BuildsSchema = z
	.strictObject({
		/** The build ID this image runs: v1. */
		latest: z.string().min(1),
		/** Newest first: one entry per release, saying what changed for in-flight workflows. */
		builds: z.array(
			z.strictObject({
				/** When it was released. */
				date: z.iso.date(),
				/** What it changes. */
				desc: z.string().min(1),
				/** Its ID, which names its container classes: v1 → EngineMainV1, EngineMediaV1. */
				buildId: z.string().min(1),
			}),
		),
	})
	.refine((manifest) => manifest.builds.some((build) => build.buildId === manifest.latest), {
		message: "latest must be one of the builds",
	});

/** One level above both src/ (tsx) and dist/ (node). */
const BUILD_FILE = new URL("../build.json", import.meta.url);

/** The build this process runs. */
export const BUILD_ID = BuildsSchema.parse(JSON.parse(readFileSync(BUILD_FILE, "utf8"))).latest;
