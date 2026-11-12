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
import { filter, map } from "remeda";

import { ARCHIVE, listFetched, PREFIX, uploadFetched } from "@/leetcode/buckets";
import { FETCHED } from "@/leetcode/copy";
import { uploadArchive } from "@/lib/archive";
import { chooseBucket, list, runInGroups, uploadAll } from "@/lib/buckets";

/** The bucket the questions go into, and every scraped file. */
const bucket = chooseBucket();
const files = await listFetched();

/** Every file uploaded, with a line of progress every so often. */
await uploadAll({ files, upload: (file) => uploadFetched(bucket, file) });

/**
 * The bucket's files of a scraped question that its folder no longer has, deleted: with
 * tmp/leetcode/raw/two-sum lacking old.png, questions/leetcode/two-sum/old.png goes, and
 * questions/leetcode/add-two-numbers/ stays when tmp/leetcode/raw has no add-two-numbers.
 */
const keys = new Set(map(files, (file) => `${PREFIX}/${file}`));
const slugs = new Set(map(files, (file) => path.dirname(file)));
const stale = filter(
	await list(bucket, `${PREFIX}/`),
	(key) => !keys.has(key) && slugs.has(path.dirname(path.relative(PREFIX, key))),
);
await runInGroups(stale, async (key) => {
	await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: key }));
});
console.log(`deleted ${stale.length} files no longer scraped`);

/** The archive sync downloads, with this machine's questions in it. */
await uploadArchive({ bucket, dir: FETCHED, files, key: ARCHIVE });
console.log(`updated ${ARCHIVE} with ${slugs.size} questions`);
