/**
 * Backs the scraped questions in tmp/leetcode/raw up to the buckets the R2 keys in scripts/.env
 * reach, the local one for r2dev's, every deployment's on production's R2 (main's, then preview's)
 * for an R2 API token's (lib/buckets.ts), under questions/leetcode/<slug>/: question.json as
 * LeetCode has it, playgrounds.json, images.json and the images. All of them go in
 * questions/leetcode.tar.gz too, which leetcode:sync downloads.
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
import { type Bucket, chooseBuckets, list, runInGroups, uploadAll } from "@/lib/buckets";
import { mapInSequence } from "@/lib/sequence";

/** Every scraped file, its key in a bucket, and the questions they are of. */
const files = await listFetched();
const keys = new Set(map(files, (file) => `${PREFIX}/${file}`));
const slugs = new Set(map(files, (file) => path.dirname(file)));

/**
 * The bucket's files of a scraped question that its folder no longer has, deleted: with
 * tmp/leetcode/raw/two-sum lacking old.png, questions/leetcode/two-sum/old.png goes, and
 * questions/leetcode/add-two-numbers/ stays when tmp/leetcode/raw has no add-two-numbers.
 */
async function deleteStale(bucket: Bucket): Promise<void> {
	const stale = filter(
		await list(bucket, `${PREFIX}/`),
		(key) => !keys.has(key) && slugs.has(path.dirname(path.relative(PREFIX, key))),
	);
	await runInGroups(stale, async (key) => {
		await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: key }));
	});
	console.log(`deleted ${stale.length} files no longer scraped from ${bucket.name}`);
}

/**
 * Backs every question up to one bucket: each file, with a line of progress every so often, then
 * the stale ones deleted, then the archive sync downloads, with this machine's questions in it.
 */
async function backUpTo(bucket: Bucket): Promise<void> {
	await uploadAll({ files, upload: (file) => uploadFetched(bucket, file) });
	await deleteStale(bucket);
	await uploadArchive({ bucket, dir: FETCHED, files, key: ARCHIVE });
	console.log(`updated ${ARCHIVE} in ${bucket.name} with ${slugs.size} questions`);
}

await mapInSequence(chooseBuckets(), backUpTo);
