/**
 * Syncs the questions from production to this machine: production's R2 into tmp/questions, then
 * into the local bucket and the local D1, which `pnpm web dev` reads.
 *
 * - Only reads production.
 * - Downloads the files tmp/questions lacks; never replaces or deletes a file there.
 * - Uploads to the local bucket the files it lacks; never replaces or deletes one there.
 * - Indexes every question in tmp/questions in the local D1, as leetcode:indexing does.
 * - Needs CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in
 *   scripts/.env, r2dev running (`docker compose up r2dev`), and the local tables
 *   (pnpm web migrate:local).
 *
 * Usage: pnpm scripts leetcode:sync
 */

import { existsSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand } from "@aws-sdk/client-s3";

import {
	BUCKET,
	each,
	list,
	localBucket,
	PREFIX,
	packagedFiles,
	productionBucket,
	upload,
} from "@/leetcode/buckets";
import { PACKAGED, PART } from "@/leetcode/copy";
import { indexQuestions } from "@/leetcode/database";

const production = productionBucket();
const local = localBucket();

/**
 * Downloads the question's missing files. A new question goes through a temporary folder, so an
 * interrupted run never leaves a question without its question.json.
 */
async function download([slug, keys]: [string, string[]]) {
	const folder = path.join(PACKAGED, slug);
	const fresh = !existsSync(folder);
	const target = fresh ? `${folder}${PART}` : folder;
	await mkdir(target, { recursive: true });
	for (const key of keys) {
		const file = path.join(target, path.basename(key));
		const { Body } = await production.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
		if (Body === undefined) throw new Error(`R2 answered no body for ${key}`);
		await writeFile(`${file}${PART}`, await Body.transformToByteArray());
		await rename(`${file}${PART}`, file);
	}
	if (fresh) await rename(target, folder);
}

const keys = await list(production, `${PREFIX}/`);
const missing = keys.filter((key) => !existsSync(path.join(PACKAGED, path.relative(PREFIX, key))));
const bySlug = Map.groupBy(missing, (key) => path.dirname(path.relative(PREFIX, key)));
await each([...bySlug], download);
console.log(`downloaded ${missing.length} of ${keys.length} files`);

const held = new Set(await list(local, `${PREFIX}/`));
const pending = (await packagedFiles()).filter((file) => !held.has(`${PREFIX}/${file}`));
await each(pending, (file) => upload(local, file));
console.log(`uploaded ${pending.length} files to the local bucket`);

console.log(`indexed ${await indexQuestions({ production: false })} questions in the local D1`);
