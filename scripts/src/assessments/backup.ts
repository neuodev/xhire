/**
 * Backs the assessments in tmp/assessments up to the local bucket, or with --remote production's
 * R2 or the bucket --endpoint and --bucket name, under assessments/curated/<slug>/.
 *
 * - Uploads each assessment.json and the data files it lists on each run, replacing the bucket's
 *   copy; a listed data file missing from tmp/assessments is skipped with a warning.
 * - Then permanently deletes the files of an assessment that it no longer lists.
 * - Never deletes an assessment tmp/assessments lacks, so a partial copy loses nothing.
 * - Needs r2dev running (`docker compose up r2dev`), or with --remote, R2_ACCESS_KEY_ID and
 *   R2_SECRET_ACCESS_KEY in scripts/.env, and CLOUDFLARE_ACCOUNT_ID without --endpoint.
 *
 * Usage: pnpm scripts assessments:backup [-- --remote [--endpoint <url>] [--bucket <name>]]
 */

import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { batch } from "@xhire/common";

import { libraryFiles, onDisk, PREFIX, slugOf, upload } from "@/assessments/buckets";
import { chooseBucket, each, list } from "@/lib/buckets";

/** Files per progress line. */
const FILES_PER_LINE = 200;

const bucket = chooseBucket(
	"pnpm scripts assessments:backup [-- --remote [--endpoint <url>] [--bucket <name>]]",
);
const listed = await libraryFiles();
const files = onDisk(listed);

for (const [index, chunk] of batch(files, FILES_PER_LINE).entries()) {
	await each(chunk, (file) => upload(bucket, file));
	console.log(
		`uploaded ${Math.min((index + 1) * FILES_PER_LINE, files.length)} of ${files.length}`,
	);
}

const library = new Set(listed.map((file) => `${PREFIX}/${file}`));
const slugs = new Set([...library].map(slugOf));
const stale = (await list(bucket, `${PREFIX}/`)).filter(
	(key) => !library.has(key) && slugs.has(slugOf(key)),
);
await each(stale, async (key) => {
	await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: key }));
});
console.log(`deleted ${stale.length} files no longer in the library`);
