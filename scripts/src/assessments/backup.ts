/**
 * Backs the assessments in tmp/assessments up to main's bucket, the local one for r2dev's keys in
 * scripts/.env or production's for an R2 API token's (lib/buckets.ts), under
 * assessments/curated/<slug>/. All of them go in assessments/curated.tar.gz too, which
 * assessments:sync downloads. On production's R2, every other deployment's bucket (preview's) is
 * then made a copy of main's assessments by R2 itself, nothing uploaded twice.
 *
 * - Uploads only the assessment.json files whose content main's bucket lacks; a folder without
 *   one is skipped with a warning.
 * - Never deletes an assessment tmp/assessments lacks, so a partial copy loses nothing; the
 *   archive keeps it too.
 * - Needs r2dev running (`docker compose up r2dev`) for the local bucket.
 *
 * Usage: pnpm scripts assessments:backup
 */
import {
	ARCHIVE,
	keepOnDisk,
	listAssessments,
	PREFIX,
	uploadAssessment,
} from "@/assessments/buckets";
import { LIBRARY } from "@/assessments/copy";
import { uploadArchive } from "@/lib/archive";
import { chooseBuckets, copyToCopies, uploadChanged } from "@/lib/buckets";

/** Every assessment.json on disk. */
const files = keepOnDisk(await listAssessments());

/**
 * Main's bucket backed up: each changed assessment, with a line of progress every so often, then
 * the archive sync downloads, with this machine's assessments in it.
 */
const buckets = chooseBuckets();
await uploadChanged({
	bucket: buckets.main,
	prefix: PREFIX,
	dir: LIBRARY,
	files,
	upload: (file) => uploadAssessment(buckets.main, file),
});
await uploadArchive({ bucket: buckets.main, dir: LIBRARY, files, key: ARCHIVE });
console.log(`updated ${ARCHIVE} in ${buckets.main.name} with ${files.length} assessments`);

/** Every other deployment's bucket given main's assessments and archive, by R2. */
await copyToCopies({ buckets, prefixes: [`${PREFIX}/`, ARCHIVE] });
