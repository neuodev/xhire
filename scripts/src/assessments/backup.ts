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
import { ARCHIVE, keepOnDisk, listAssessments, uploadAssessment } from "@/assessments/buckets";
import { LIBRARY } from "@/assessments/copy";
import { uploadArchive } from "@/lib/archive";
import { chooseBucket, uploadAll } from "@/lib/buckets";

/** The bucket the assessments go into, and every assessment.json on disk. */
const bucket = chooseBucket();
const files = keepOnDisk(await listAssessments());

/** Every file uploaded, with a line of progress every so often. */
await uploadAll({ files, upload: (file) => uploadAssessment(bucket, file) });

/** The archive sync downloads, with this machine's assessments in it. */
await uploadArchive({ bucket, dir: LIBRARY, files, key: ARCHIVE });
console.log(`updated ${ARCHIVE} with ${files.length} assessments`);
