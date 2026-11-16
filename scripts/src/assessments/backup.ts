/**
 * Backs the assessments in tmp/assessments up to the buckets the R2 keys in scripts/.env reach,
 * the local one for r2dev's, every deployment's on production's R2 (main's, then preview's) for an
 * R2 API token's (lib/buckets.ts), under assessments/curated/<slug>/. All of them go in
 * assessments/curated.tar.gz too, which assessments:sync downloads.
 *
 * - Uploads each assessment.json on each run, replacing the bucket's copy; a folder without one is
 *   skipped with a warning.
 * - Never deletes an assessment tmp/assessments lacks, so a partial copy loses nothing; the
 *   archive keeps it too.
 * - Needs r2dev running (`docker compose up r2dev`) for the local bucket.
 *
 * Usage: pnpm scripts assessments:backup
 */
import { ARCHIVE, keepOnDisk, listAssessments, uploadAssessment } from "@/assessments/buckets";
import { LIBRARY } from "@/assessments/copy";
import { uploadArchive } from "@/lib/archive";
import { type Bucket, chooseBuckets, uploadAll } from "@/lib/buckets";
import { mapInSequence } from "@/lib/sequence";

/** Every assessment.json on disk. */
const files = keepOnDisk(await listAssessments());

/**
 * Backs every assessment up to one bucket: each file, with a line of progress every so often,
 * then the archive sync downloads, with this machine's assessments in it.
 */
async function backUpTo(bucket: Bucket): Promise<void> {
	await uploadAll({ files, upload: (file) => uploadAssessment(bucket, file) });
	await uploadArchive({ bucket, dir: LIBRARY, files, key: ARCHIVE });
	console.log(`updated ${ARCHIVE} in ${bucket.name} with ${files.length} assessments`);
}

await mapInSequence(chooseBuckets(), backUpTo);
