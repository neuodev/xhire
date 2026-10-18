import { readFileSync } from "node:fs";
import { z } from "zod";

/**
 * Worker Versioning: Temporal pins each workflow to the build that started it. The
 * deployment is fixed; the build is build.json's `latest`, baked into the image, so the
 * image and the containers Worker's container class for it (containers/wrangler.jsonc) always
 * agree.
 */
export const DEPLOYMENT_NAME = "engine";

const BuildsSchema = z
	.strictObject({
		latest: z.string().min(1),
		/** Newest first: one entry per release, saying what changed for in-flight workflows. */
		builds: z.array(
			z.strictObject({
				date: z.iso.date(),
				desc: z.string().min(1),
				buildId: z.string().min(1),
			}),
		),
	})
	.refine((manifest) => manifest.builds.some((build) => build.buildId === manifest.latest), {
		message: "latest must be one of the builds",
	});

/** One level above both src/ (tsx) and dist/ (node). */
const BUILD_FILE = new URL("../build.json", import.meta.url);

export const BUILD_ID = BuildsSchema.parse(JSON.parse(readFileSync(BUILD_FILE, "utf8"))).latest;
