/**
 * Backs the packaged questions in tmp/questions up to production's R2, under
 * questions/leetcode/<slug>/.
 *
 * - Uploads every file on each run, replacing the bucket's copy.
 * - Then permanently deletes the files of a packaged question that its folder no longer has.
 * - Never deletes a question tmp/questions lacks, so a partial copy loses nothing.
 * - Needs CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in scripts/.env.
 *
 * Usage: pnpm scripts leetcode:backup
 */

import path from "node:path";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { batch } from "@xhire/common";

import {
	BUCKET,
	each,
	list,
	PREFIX,
	packagedFiles,
	productionBucket,
	upload,
} from "@/leetcode/buckets";

/** Files per progress line. */
const FILES_PER_LINE = 200;

const bucket = productionBucket();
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
	await bucket.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
});
console.log(`deleted ${stale.length} files no longer packaged`);
