/**
 * Worker Versioning: Temporal pins each workflow to the build that started it. The deployments are
 * fixed; the build is the engine's version, package.json's `version`, baked into the image, so the
 * image and the containers Worker's container classes for it (containers/wrangler.jsonc) always
 * agree.
 *
 * The version is semver, bumped by what a release changes for the workflows Temporal has pinned to
 * the build before it:
 *   major  workflow code changes in a way a run started on the old build could not replay
 *   minor  something new that leaves the old build's runs replaying as they were
 *   patch  a fix, as to an activity, that leaves workflow code as it was
 *   1.0.0 → an activity's fix → 1.0.1;  1.0.1 → a workflow waits on a new signal → 2.0.0
 */
import { readFileSync } from "node:fs";
import { z } from "zod";

/** The Worker Deployment of the main worker, running the workflows (worker.ts). */
export const MAIN_DEPLOYMENT_NAME = "engine-main";

/** The Worker Deployment of the engine-media worker, which renders video (media.ts). */
export const MEDIA_DEPLOYMENT_NAME = "engine-media";

/**
 * A semver version, its three numbers alone, as an image tag and a container class can carry it:
 * "1.0.1", never "v1" or "1.0.1-beta".
 */
const SEMVER = /^\d+\.\d+\.\d+$/;

/** The slice of package.json read here: the engine's version. Loose: a package.json holds much more. */
const PackageJsonSchema = z.looseObject({ version: z.string().regex(SEMVER) });

/** One level above both src/ (tsx) and dist/ (node): the engine's package.json. */
const PACKAGE_JSON = new URL("../package.json", import.meta.url);

/** The build this process runs: package.json's version, "1.0.1". */
export const BUILD_ID = PackageJsonSchema.parse(
	JSON.parse(readFileSync(PACKAGE_JSON, "utf8")),
).version;
