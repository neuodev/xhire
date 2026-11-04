/**
 * A folder kept in the bucket as one archive (.tar.gz), next to its files, so that sync fetches
 * it whole with `wrangler r2 object get`: one object, no listing, and no keys, only wrangler's
 * login for production's bucket and nothing for the local one. Backup merges this machine's items into it; sync downloads it and adds what the folder
 * lacks. Both work in the folder's archive and .part folder beside it, removed after.
 *
 *   backup: xhire/questions/leetcode.tar.gz + tmp/leetcode/raw → tmp/leetcode/raw.part
 *           → tmp/leetcode/raw.tar.gz → xhire/questions/leetcode.tar.gz
 *   sync:   xhire/questions/leetcode.tar.gz → tmp/leetcode/raw.tar.gz → tmp/leetcode/raw.part
 *           → the files tmp/leetcode/raw lacks
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { safeAsync, safePromise } from "@xhire/common";

import { BUCKET, type Bucket } from "@/lib/buckets";
import { accountId, WEB_CONFIG } from "@/lib/cloudflare";
import { PART } from "@/lib/files";
import { ROOT } from "@/lib/root";

/** Runs a program to its end; throws its stderr when it fails. */
const run = promisify(execFile);

/** What an archive is served as. */
const CONTENT_TYPE = "application/gzip";

/** Where wrangler keeps web's local bindings, the local bucket among them, as r2dev does. */
const LOCAL_STATE = path.join(ROOT, "web/.wrangler/state");

/** S3's name for a key the bucket lacks, as R2 and r2dev both answer it. */
const NO_SUCH_KEY = "NoSuchKey";

/** wrangler's own entry point, run with this Node: the one the scripts depend on. */
const WRANGLER = path.join(
	path.dirname(fileURLToPath(import.meta.resolve("wrangler/package.json"))),
	"bin/wrangler.js",
);

/** The archive of a folder, beside it: tmp/leetcode/raw → tmp/leetcode/raw.tar.gz. */
function archiveOf(dir: string): string {
	return `${dir}.tar.gz`;
}

/** The item (question, assessment) a file is in, its first folder: two-sum/e16f.png → two-sum. */
function itemOf(file: string): string {
	const [item] = file.split(path.sep);
	return item;
}

/**
 * Writes the bucket's archive under the key to the path, when it has one; false when it has
 * none yet (S3's NoSuchKey), e.g. before the first backup. Any other failure throws.
 */
async function previous({
	bucket,
	key,
	archive,
}: {
	bucket: Bucket;
	key: string;
	archive: string;
}): Promise<boolean> {
	const got = await safePromise(
		bucket.client.send(new GetObjectCommand({ Bucket: bucket.name, Key: key })),
	);
	if (got.errored() && got.error().name === NO_SUCH_KEY) return false;
	const { Body } = got.unwrap();
	if (Body === undefined) throw new Error(`the bucket sent no body for ${key}`);
	await writeFile(archive, await Body.transformToByteArray());
	return true;
}

/**
 * Updates the bucket's archive under the key with the files, relative to the folder, as the
 * backup that uploads them leaves the bucket: each item the files are in replaced by this
 * machine's, every other item the archive held kept, so a machine with part of the folder loses
 * none of the rest. The archive and its unpacked copy on disk are removed after.
 *   archive holding two-sum/ and add-two-numbers/, files of two-sum/ only
 *   → two-sum/ as this machine has it, add-two-numbers/ as it was
 */
export async function uploadArchive({
	bucket,
	dir,
	files,
	key,
}: {
	bucket: Bucket;
	dir: string;
	files: string[];
	key: string;
}): Promise<void> {
	/** The bucket's archive so far, unpacked beside the folder; nothing before the first backup. */
	const archive = archiveOf(dir);
	const merged = `${dir}${PART}`;
	await rm(merged, { recursive: true, force: true });
	await mkdir(merged, { recursive: true });
	if (await previous({ bucket, key, archive })) await run("tar", ["-xzf", archive, "-C", merged]);

	/** Each of this machine's items in place of the archive's copy. */
	for (const item of new Set(files.map(itemOf)))
		await rm(path.join(merged, item), { recursive: true, force: true });
	for (const file of files) {
		await mkdir(path.dirname(path.join(merged, file)), { recursive: true });
		await copyFile(path.join(dir, file), path.join(merged, file));
	}

	/**
	 * The merged folder, packed and uploaded. COPYFILE_DISABLE keeps macOS's tar from adding a ._
	 * file of metadata for each file.
	 */
	const env = { ...process.env, COPYFILE_DISABLE: "1" };
	await run("tar", ["-czf", archive, "-C", merged, "."], { env });
	const body = await readFile(archive);
	await bucket.client.send(
		new PutObjectCommand({ Bucket: bucket.name, Key: key, Body: body, ContentType: CONTENT_TYPE }),
	);

	/** What is left on disk, removed. */
	await rm(merged, { recursive: true, force: true });
	await rm(archive, { force: true });
}

/**
 * Where wrangler reads the bucket from: production's, signed in as whoever ran `wrangler login`;
 * or the local one, from the files `pnpm web dev` and r2dev keep it in, with no login.
 *   remote → --remote;  local → --local --persist-to web/.wrangler/state
 */
function storage(remote: boolean): string[] {
	if (remote) return ["--remote"];
	return ["--local", "--persist-to", LOCAL_STATE];
}

/** Why wrangler could not download the archive: for the local bucket, no local backup yet. */
function failure({ key, remote }: { key: string; remote: boolean }): string {
	if (!remote)
		return `could not download ${key} from the local bucket: no local backup has written it yet`;
	return `could not download ${key} with wrangler: no backup has written it yet, or wrangler is not signed in (pnpm --filter @xhire/web exec wrangler login)`;
}

/**
 * Downloads the archive under the key with wrangler, from production's bucket or the local one,
 * into the folder's archive on disk; returns its path. The account is web's, as a login can
 * reach several.
 */
async function download({
	dir,
	key,
	remote,
}: {
	dir: string;
	key: string;
	remote: boolean;
}): Promise<string> {
	const archive = archiveOf(dir);
	await mkdir(path.dirname(archive), { recursive: true });
	const args = [WRANGLER, "r2", "object", "get", `${BUCKET}/${key}`, ...storage(remote)];
	const options = { env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId() } };
	await safeAsync(() =>
		run(process.execPath, [...args, "--file", archive, "--config", WEB_CONFIG], options),
	).unwrap(failure({ key, remote }));
	return archive;
}

/**
 * Every file under the folder, relative to it:
 *   tmp/leetcode/raw.part holding two-sum/question.json and two-sum/e16f.png
 *   → ["two-sum/question.json", "two-sum/e16f.png"]
 */
async function filesIn(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { recursive: true, withFileTypes: true });
	return entries
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));
}

/**
 * Moves the item's missing files from the unpacked archive into the folder. An item the folder
 * lacks moves whole, so an interrupted run never leaves one half there; one it has gets each
 * missing file on its own.
 *   ["two-sum", ["two-sum/question.json", "two-sum/e16f.png"]], no tmp/leetcode/raw/two-sum
 *   → tmp/leetcode/raw.part/two-sum moves to tmp/leetcode/raw/two-sum
 */
async function place({
	unpacked,
	dir,
	item,
	files,
}: {
	unpacked: string;
	dir: string;
	item: string;
	files: string[];
}): Promise<void> {
	if (!existsSync(path.join(dir, item)))
		return rename(path.join(unpacked, item), path.join(dir, item));
	for (const file of files) {
		await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
		await rename(path.join(unpacked, file), path.join(dir, file));
	}
}

/**
 * Downloads the archive under the key with wrangler, from production's bucket with `remote` or
 * else the local one, and adds to the folder the files it lacks, item (question, assessment) by
 * item; never replaces or deletes a file there. Returns how many files it added, of how many the
 * archive holds: an archive of 30 files, 12 of them new, gives { added: 12, total: 30 }.
 */
export async function downloadArchive({
	dir,
	key,
	remote,
}: {
	dir: string;
	key: string;
	remote: boolean;
}): Promise<{ added: number; total: number }> {
	/** The archive, unpacked beside the folder, so each move into it is a rename. */
	const archive = await download({ dir, key, remote });
	const unpacked = `${dir}${PART}`;
	await rm(unpacked, { recursive: true, force: true });
	await mkdir(unpacked, { recursive: true });
	await run("tar", ["-xzf", archive, "-C", unpacked]);

	/** The files the folder lacks, moved in item by item: two-sum/question.json is two-sum's. */
	const files = await filesIn(unpacked);
	const missing = files.filter((file) => !existsSync(path.join(dir, file)));
	const byItem = Map.groupBy(missing, itemOf);
	await mkdir(dir, { recursive: true });
	for (const [item, itemFiles] of byItem) await place({ unpacked, dir, item, files: itemFiles });

	/** What is left of the archive, removed. */
	await rm(unpacked, { recursive: true, force: true });
	await rm(archive, { force: true });
	return { added: missing.length, total: files.length };
}
