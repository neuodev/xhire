/**
 * Backs the scraped questions in tmp/leetcode/raw up to main's bucket, the local one for r2dev's
 * keys in scripts/.env or production's for an R2 API token's (lib/buckets.ts), under
 * questions/leetcode/<slug>/: question.json as LeetCode has it, playgrounds.json, images.json and
 * the images. All of them go in questions/leetcode.tar.gz too, which leetcode:sync downloads. On
 * production's R2, every other deployment's bucket (preview's) is then made a copy of main's
 * questions by R2 itself, nothing uploaded twice.
 *
 * - Uploads only the files whose content main's bucket lacks: a run with nothing new scraped
 *   uploads none.
 * - Then permanently deletes the files of a scraped question that its folder no longer has.
 * - Never deletes a question tmp/leetcode/raw lacks, so a partial copy loses nothing; the
 *   archive keeps it too.
 * - Needs r2dev running (`docker compose up r2dev`) for the local bucket.
 *
 * Usage: pnpm scripts leetcode:backup
 */
import path from "node:path";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { filter, keys, map } from "remeda";

import { ARCHIVE, listFetched, PREFIX, uploadFetched } from "@/leetcode/buckets";
import { FETCHED } from "@/leetcode/copy";
import { uploadArchive } from "@/lib/archive";
import {
	type Bucket,
	chooseBuckets,
	copyToCopies,
	listEtags,
	mapInPool,
	uploadChanged,
} from "@/lib/buckets";

/** Every scraped file, its key in a bucket, and the questions they are of. */
const files = await listFetched();
const fileKeys = new Set(map(files, (file) => `${PREFIX}/${file}`));
const slugs = new Set(map(files, (file) => path.dirname(file)));

/**
 * The bucket's files of a scraped question that its folder no longer has, deleted: with
 * tmp/leetcode/raw/two-sum lacking old.png, questions/leetcode/two-sum/old.png goes, and
 * questions/leetcode/add-two-numbers/ stays when tmp/leetcode/raw has no add-two-numbers.
 */
async function deleteStale(bucket: Bucket): Promise<void> {
	const stale = filter(
		keys(await listEtags(bucket, `${PREFIX}/`)),
		(key) => !fileKeys.has(key) && slugs.has(path.dirname(path.relative(PREFIX, key))),
	);
	await mapInPool(stale, async (key) => {
		await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: key }));
	});
	console.log(`deleted ${stale.length} files no longer scraped from ${bucket.name}`);
}

/**
 * Main's bucket backed up: each changed file, with a line of progress every so often, then the
 * stale ones deleted, then the archive sync downloads, with this machine's questions in it.
 */
const buckets = chooseBuckets();
await uploadChanged({
	bucket: buckets.main,
	prefix: PREFIX,
	dir: FETCHED,
	files,
	upload: (file) => uploadFetched(buckets.main, file),
});
await deleteStale(buckets.main);
await uploadArchive({ bucket: buckets.main, dir: FETCHED, files, key: ARCHIVE });
console.log(`updated ${ARCHIVE} in ${buckets.main.name} with ${slugs.size} questions`);

/** Every other deployment's bucket given main's questions and archive, by R2. */
await copyToCopies({ buckets, prefixes: [`${PREFIX}/`, ARCHIVE] });
