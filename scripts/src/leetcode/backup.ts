/**
 * Backs the scraped questions in tmp/leetcode/raw up to the bucket the R2 keys in scripts/.env
 * reach, the local one for r2dev's, production's R2 for an R2 API token's (lib/buckets.ts),
 * under questions/leetcode/<slug>/: question.json as LeetCode has it, playgrounds.json,
 * images.json and the images. All of them go in questions/leetcode.tar.gz too, which
 * leetcode:sync downloads.
 *
 * - Uploads every file on each run, replacing the bucket's copy.
 * - Then permanently deletes the files of a scraped question that its folder no longer has.
 * - Never deletes a question tmp/leetcode/raw lacks, so a partial copy loses nothing; the
 *   archive keeps it too.
 * - Needs r2dev running (`docker compose up r2dev`) for the local bucket.
 *
 * Usage: pnpm scripts leetcode:backup
 */

import path from "node:path";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { batch } from "@xhire/common";

import { ARCHIVE, fetchedFiles, PREFIX, upload } from "@/leetcode/buckets";
import { FETCHED } from "@/leetcode/copy";
import { uploadArchive } from "@/lib/archive";
import { chooseBucket, each, list } from "@/lib/buckets";

/** Files per progress line. */
const FILES_PER_LINE = 200;

/** The bucket the questions go into, and every scraped file. */
const bucket = chooseBucket();
const files = await fetchedFiles();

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

/**
 * The bucket's files of a scraped question that its folder no longer has, deleted: with
 * tmp/leetcode/raw/two-sum lacking old.png, questions/leetcode/two-sum/old.png goes, and
 * questions/leetcode/add-two-numbers/ stays when tmp/leetcode/raw has no add-two-numbers.
 */
const scraped = new Set(files.map((file) => `${PREFIX}/${file}`));
const slugs = new Set(files.map((file) => path.dirname(file)));
const stale = (await list(bucket, `${PREFIX}/`)).filter(
	(key) => !scraped.has(key) && slugs.has(path.dirname(path.relative(PREFIX, key))),
);
await each(stale, async (key) => {
	await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: key }));
});
console.log(`deleted ${stale.length} files no longer scraped`);

/** The archive sync downloads, with this machine's questions in it. */
await uploadArchive({ bucket, dir: FETCHED, files, key: ARCHIVE });
console.log(`updated ${ARCHIVE} with ${slugs.size} questions`);
