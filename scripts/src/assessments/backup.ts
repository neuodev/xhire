/**
 * Backs the assessments in tmp/assessments up to the local bucket, or with --remote production's
 * R2 or the bucket --endpoint and --bucket name, under assessments/curated/<slug>/.
 *
 * - Uploads each assessment.json on each run, replacing the bucket's copy; a folder without one is
 *   skipped with a warning.
 * - Never deletes an assessment tmp/assessments lacks, so a partial copy loses nothing.
 * - Needs r2dev running (`docker compose up r2dev`), or with --remote, R2_ACCESS_KEY_ID and
 *   R2_SECRET_ACCESS_KEY in scripts/.env, and CLOUDFLARE_ACCOUNT_ID without --endpoint.
 *
 * Usage: pnpm scripts assessments:backup [-- --remote [--endpoint <url>] [--bucket <name>]]
 */

import { batch } from "@xhire/common";

import { libraryFiles, onDisk, upload } from "@/assessments/buckets";
import { chooseBucket, each } from "@/lib/buckets";

/** Files per progress line. */
const FILES_PER_LINE = 200;

const bucket = chooseBucket(
	"pnpm scripts assessments:backup [-- --remote [--endpoint <url>] [--bucket <name>]]",
);
const files = onDisk(await libraryFiles());

for (const [index, chunk] of batch(files, FILES_PER_LINE).entries()) {
	await each(chunk, (file) => upload(bucket, file));
	console.log(
		`uploaded ${Math.min((index + 1) * FILES_PER_LINE, files.length)} of ${files.length}`,
	);
}
