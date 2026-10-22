/**
 * Syncs the assessments to this machine: the local bucket, or with --remote production's R2 or the
 * bucket --endpoint and --bucket name, into tmp/assessments, then into the local bucket and the
 * local D1, which `pnpm web dev` reads.
 *
 * - Only reads the bucket it syncs from.
 * - Downloads the files tmp/assessments lacks; never replaces or deletes a file there.
 * - Uploads to the local bucket the files it lacks; never replaces or deletes one there.
 * - Indexes every assessment in tmp/assessments in the local D1, as assessments:indexing does.
 * - Needs r2dev running (`docker compose up r2dev`), the local tables (pnpm web migrate:local),
 *   and with --remote, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in scripts/.env, and
 *   CLOUDFLARE_ACCOUNT_ID without --endpoint.
 *
 * Usage: pnpm scripts assessments:sync [-- --remote [--endpoint <url>] [--bucket <name>]]
 */

import { existsSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand } from "@aws-sdk/client-s3";

import { libraryFiles, onDisk, PREFIX, slugOf, upload } from "@/assessments/buckets";
import { LIBRARY } from "@/assessments/copy";
import { indexAssessments } from "@/assessments/database";
import { chooseBucket, each, list, localBucket } from "@/lib/buckets";
import { PART } from "@/lib/files";

const source = chooseBucket(
	"pnpm scripts assessments:sync [-- --remote [--endpoint <url>] [--bucket <name>]]",
);
const local = localBucket();

/**
 * Downloads the assessment's missing files, each at its path in the folder. A new assessment goes
 * through a temporary folder, so an interrupted run never leaves one without its assessment.json.
 */
async function download([slug, keys]: [string, string[]]) {
	const folder = path.join(LIBRARY, slug);
	const fresh = !existsSync(folder);
	const target = fresh ? `${folder}${PART}` : folder;
	for (const key of keys) {
		const file = path.join(target, path.relative(path.join(PREFIX, slug), key));
		await mkdir(path.dirname(file), { recursive: true });
		const get = new GetObjectCommand({ Bucket: source.name, Key: key });
		const { Body } = await source.client.send(get);
		if (Body === undefined) throw new Error(`the bucket sent no body for ${key}`);
		await writeFile(`${file}${PART}`, await Body.transformToByteArray());
		await rename(`${file}${PART}`, file);
	}
	if (fresh) await rename(target, folder);
}

const keys = await list(source, `${PREFIX}/`);
const missing = keys.filter((key) => !existsSync(path.join(LIBRARY, path.relative(PREFIX, key))));
await each([...Map.groupBy(missing, slugOf)], download);
console.log(`downloaded ${missing.length} of ${keys.length} files`);

const held = new Set(await list(local, `${PREFIX}/`));
const pending = onDisk(await libraryFiles()).filter((file) => !held.has(`${PREFIX}/${file}`));
await each(pending, (file) => upload(local, file));
console.log(`uploaded ${pending.length} files to the local bucket`);

console.log(`indexed ${await indexAssessments({ production: false })} assessments in the local D1`);
