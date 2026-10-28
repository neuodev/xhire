/**
 * Backs the assessments in tmp/assessments up to the bucket the R2 keys in scripts/.env reach,
 * the local one for r2dev's, production's R2 for an R2 API token's (lib/buckets.ts), under
 * assessments/curated/<slug>/. All of them go in assessments/curated.tar.gz too, which
 * assessments:sync downloads.
 *
 * - Uploads each assessment.json on each run, replacing the bucket's copy; a folder without one is
 *   skipped with a warning.
 * - Never deletes an assessment tmp/assessments lacks, so a partial copy loses nothing; the
 *   archive keeps it too.
 * - Needs r2dev running (`docker compose up r2dev`) for the local bucket.
 *
 * Usage: pnpm scripts assessments:backup
 */

import { batch } from "@xhire/common";

import { ARCHIVE, libraryFiles, onDisk, upload } from "@/assessments/buckets";
import { LIBRARY } from "@/assessments/copy";
import { uploadArchive } from "@/lib/archive";
import { chooseBucket, each } from "@/lib/buckets";

/** Files per progress line. */
const FILES_PER_LINE = 200;

/** The bucket the assessments go into, and every assessment.json on disk. */
const bucket = chooseBucket();
const files = onDisk(await libraryFiles());

/**
 * Every file uploaded, a progress line per FILES_PER_LINE: 450 files print
 * "uploaded 200 of 450", "uploaded 400 of 450", then "uploaded 450 of 450".
 */
for (const [index, chunk] of batch(files, FILES_PER_LINE).entries()) {
	await each(chunk, (file) => upload(bucket, file));
	console.log(
		`uploaded ${Math.min((index + 1) * FILES_PER_LINE, files.length)} of ${files.length}`,
	);
}

/** The archive sync downloads, with this machine's assessments in it. */
await uploadArchive({ bucket, dir: LIBRARY, files, key: ARCHIVE });
console.log(`updated ${ARCHIVE} with ${files.length} assessments`);
