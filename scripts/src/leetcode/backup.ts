/**
 * Backs the packaged questions in tmp/questions up to the local bucket, or with --remote
 * production's R2 or the bucket --endpoint and --bucket name, under questions/leetcode/<slug>/.
 *
 * - Uploads every file on each run, replacing the bucket's copy.
 * - Then permanently deletes the files of a packaged question that its folder no longer has.
 * - Never deletes a question tmp/questions lacks, so a partial copy loses nothing.
 * - Needs r2dev running (`docker compose up r2dev`), or with --remote, R2_ACCESS_KEY_ID and
 *   R2_SECRET_ACCESS_KEY in scripts/.env, and CLOUDFLARE_ACCOUNT_ID without --endpoint.
 *
 * Usage: pnpm scripts leetcode:backup [-- --remote [--endpoint <url>] [--bucket <name>]]
 */

import path from "node:path";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { batch } from "@xhire/common";

import { PREFIX, packagedFiles, upload } from "@/leetcode/buckets";
import { chooseBucket, each, list } from "@/lib/buckets";

/** Files per progress line. */
const FILES_PER_LINE = 200;

const bucket = chooseBucket(
	"pnpm scripts leetcode:backup [-- --remote [--endpoint <url>] [--bucket <name>]]",
);
const files = await packagedFiles();

for (const [index, chunk] of batch(files, FILES_PER_LINE).entries()) {
	await each(chunk, (file) => upload(bucket, file));
	console.log(
		`uploaded ${Math.min((index + 1) * FILES_PER_LINE, files.length)} of ${files.length}`,
	);
}

const packaged = new Set(files.map((file) => `${PREFIX}/${file}`));
const slugs = new Set(files.map((file) => path.dirname(file)));
const stale = (await list(bucket, `${PREFIX}/`)).filter(
	(key) => !packaged.has(key) && slugs.has(path.dirname(path.relative(PREFIX, key))),
);
await each(stale, async (key) => {
	await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: key }));
});
console.log(`deleted ${stale.length} files no longer packaged`);
