/**
 * A folder kept in the bucket as one archive (.tar.gz), next to its files, so that sync fetches it
 * whole with `wrangler r2 object get`: one object, no listing, and no keys, only wrangler's login
 * for production's bucket and nothing for the local one. Backup merges this machine's items into
 * it; sync downloads it and adds what the folder lacks. Both work in the folder's archive and .part
 * folder beside it, removed after.
 *
 *   backup: xhire/questions/leetcode.tar.gz + tmp/leetcode/raw → tmp/leetcode/raw.part
 *           → tmp/leetcode/raw.tar.gz → xhire/questions/leetcode.tar.gz
 *   sync:   xhire/questions/leetcode.tar.gz → tmp/leetcode/raw.tar.gz → tmp/leetcode/raw.part
 *           → the files tmp/leetcode/raw lacks
 *
 * Files are copied and moved one at a time (lib/sequence.ts), as a folder holds thousands (every
 * question's images), more than a process may hold open at once.
 */
import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { BUCKET_BY_DEPLOYMENT, CLOUDFLARE, safe } from "@xhire/common";
import { entries, filter, groupBy, map, pipe, unique } from "remeda";

import type { Bucket } from "@/lib/buckets";
import { PART } from "@/lib/files";
import { mapInSequence } from "@/lib/sequence";
import { LOCAL_STATE, WEB_CONFIG } from "@/lib/web";

/** Runs a program to its end; throws its stderr when it fails. */
const runProgram = promisify(execFile);

/** What an archive is served as. */
const CONTENT_TYPE = "application/gzip";

/** S3's name for a key the bucket lacks, as R2 and r2dev both answer it. */
const NO_SUCH_KEY = "NoSuchKey";

/**
 * How often the download's progress is printed, as a line of its own, in milliseconds. Never
 * redrawn in place: turbo, which runs `pnpm scripts leetcode:sync`, holds back a line until it
 * ends, terminal or not, so a line redrawn with \r would show only once the task exits. Each
 * print adds a line: a 30 s download → 30 lines.
 */
const PROGRESS_MS = 1000;

/** Bytes in a megabyte, as the progress line counts them: decimal, as Cloudflare's dashboard does. */
const BYTES_PER_MB = 1_000_000;

/** Milliseconds in a second, for the download's speed. */
const MS_PER_SECOND = 1000;

/** wrangler's own entry point, run with this Node: the one the scripts depend on. */
const WRANGLER = path.join(
	path.dirname(fileURLToPath(import.meta.resolve("wrangler/package.json"))),
	"bin/wrangler.js",
);

/** The archive of a folder, beside it: tmp/leetcode/raw → tmp/leetcode/raw.tar.gz. */
function locateArchive(dir: string): string {
	return `${dir}.tar.gz`;
}

/** The item (question, assessment) a file is in, its first folder: two-sum/e16f.png → two-sum. */
function findItem(file: string): string {
	const [item] = file.split(path.sep);
	return item;
}

/**
 * Copies the file, relative to both folders, from one into the other, making its folders:
 *   { from: tmp/leetcode/raw, to: tmp/leetcode/raw.part, file: two-sum/e16f.png }
 *   → tmp/leetcode/raw.part/two-sum/e16f.png
 */
async function copyInto({ from, to, file }: { from: string; to: string; file: string }) {
	await mkdir(path.dirname(path.join(to, file)), { recursive: true });
	await copyFile(path.join(from, file), path.join(to, file));
}

/**
 * Moves the file, relative to both folders, from one into the other, making its folders:
 *   { from: tmp/leetcode/raw.part, to: tmp/leetcode/raw, file: two-sum/e16f.png }
 *   → tmp/leetcode/raw/two-sum/e16f.png
 */
async function moveInto({ from, to, file }: { from: string; to: string; file: string }) {
	await mkdir(path.dirname(path.join(to, file)), { recursive: true });
	await rename(path.join(from, file), path.join(to, file));
}

/**
 * Writes the bucket's archive under the key to the path, when it has one; false when it has
 * none yet (S3's NoSuchKey), e.g. before the first backup. Any other failure throws.
 */
async function fetchPrevious({
	bucket,
	key,
	archive,
}: {
	bucket: Bucket;
	key: string;
	archive: string;
}): Promise<boolean> {
	/** The object, or false for a key the bucket lacks; any other failure is thrown just below. */
	const got = await safe(
		bucket.client.send(new GetObjectCommand({ Bucket: bucket.name, Key: key })),
	);
	if (got.errored() && got.error().name === NO_SUCH_KEY) return false;

	/** Its body, written whole to the archive's path. */
	const object = got.unwrap();
	if (object.Body === undefined) throw new Error(`the bucket sent no body for ${key}`);
	await writeFile(archive, await object.Body.transformToByteArray());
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
	const archive = locateArchive(dir);
	const merged = `${dir}${PART}`;
	await rm(merged, { recursive: true, force: true });
	await mkdir(merged, { recursive: true });
	const fetched = await fetchPrevious({ bucket, key, archive });
	if (fetched) await runProgram("tar", ["-xzf", archive, "-C", merged]);

	/** Each of this machine's items in place of the archive's copy, one file at a time. */
	await mapInSequence(unique(map(files, findItem)), (item) =>
		rm(path.join(merged, item), { recursive: true, force: true }),
	);
	await mapInSequence(files, (file) => copyInto({ from: dir, to: merged, file }));

	/**
	 * The merged folder, packed and uploaded. COPYFILE_DISABLE keeps macOS's tar from adding a ._
	 * file of metadata for each file.
	 */
	const env = { ...process.env, COPYFILE_DISABLE: "1" };
	await runProgram("tar", ["-czf", archive, "-C", merged, "."], { env });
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
function chooseStorage(remote: boolean): string[] {
	if (remote) return ["--remote"];
	return ["--local", "--persist-to", LOCAL_STATE];
}

/** Why wrangler could not download the archive: for the local bucket, no local backup yet. */
function explainFailure({ key, remote }: { key: string; remote: boolean }): string {
	if (!remote)
		return `could not download ${key} from the local bucket: no local backup has written it yet`;
	return `could not download ${key} with wrangler: no backup has written it yet, or wrangler is not signed in (pnpm --filter @xhire/web exec wrangler login)`;
}

/**
 * How many bytes of the file are on disk so far: 0 before wrangler has created it.
 *   48,200,000 bytes written → 48200000;  no file yet → 0
 */
function countBytes(file: string): number {
	const stats = statSync(file, { throwIfNoEntry: false });
	if (stats === undefined) return 0;
	return stats.size;
}

/**
 * The download's progress: the megabytes so far, and their average speed since it started.
 *   48,200,000 bytes after 7,900 ms → 48.2 MB, at 48.2 / 7.9 = 6.1 MB/s
 *   → "downloading questions/leetcode.tar.gz: 48.2 MB, 6.1 MB/s"
 */
function formatProgress({ key, bytes, ms }: { key: string; bytes: number; ms: number }): string {
	const mb = bytes / BYTES_PER_MB;
	const speed = mb / (ms / MS_PER_SECOND);
	return `downloading ${key}: ${mb.toFixed(1)} MB, ${speed.toFixed(1)} MB/s`;
}

/**
 * Shows the archive's download on stderr, as wrangler shows nothing until it is done: what
 * wrangler has written of the archive so far, a line every PROGRESS_MS. Returns the function
 * that stops it, which prints the last line.
 *   "downloading questions/leetcode.tar.gz: 48.2 MB, 6.1 MB/s\n" every 1 s
 */
function showProgress({ key, archive }: { key: string; archive: string }): () => void {
	const start = performance.now();

	/** The progress so far, printed as a line. */
	const print = () => {
		const line = formatProgress({ key, bytes: countBytes(archive), ms: performance.now() - start });
		process.stderr.write(`${line}\n`);
	};
	const timer = setInterval(print, PROGRESS_MS);

	/** The last line. */
	return () => {
		clearInterval(timer);
		print();
	};
}

/**
 * Downloads the archive under the key with wrangler, from production's bucket or the local one,
 * into the folder's archive on disk, showing its progress as it goes; returns its path. The
 * account is ours (CLOUDFLARE.account), as a login can reach several.
 */
async function downloadWithWrangler({
	dir,
	key,
	remote,
}: {
	dir: string;
	key: string;
	remote: boolean;
}): Promise<string> {
	/**
	 * wrangler's command, which names the object `<bucket>/<key>`, from main's bucket, where every
	 * backup goes first: xhire/questions/leetcode.tar.gz → tmp/leetcode/raw.tar.gz. An archive an
	 * interrupted run left there is removed first, so the progress counts none of it: 866 MB left
	 * over would show as 866 MB downloaded until wrangler starts writing over it.
	 */
	const archive = locateArchive(dir);
	await mkdir(path.dirname(archive), { recursive: true });
	await rm(archive, { force: true });
	const object = `${BUCKET_BY_DEPLOYMENT.main}/${key}`;
	const args = [WRANGLER, "r2", "object", "get", object, ...chooseStorage(remote)];
	const options = { env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account } };

	/** wrangler run with the progress shown, its line ended before any failure is thrown. */
	const stop = showProgress({ key, archive });
	const downloaded = await safe(
		runProgram(process.execPath, [...args, "--file", archive, "--config", WEB_CONFIG], options),
	);
	stop();
	downloaded.unwrap(explainFailure({ key, remote }));
	return archive;
}

/**
 * Every file under the folder, relative to it:
 *   tmp/leetcode/raw.part holding two-sum/question.json and two-sum/e16f.png
 *   → ["two-sum/question.json", "two-sum/e16f.png"]
 */
async function listFiles(dir: string): Promise<string[]> {
	return pipe(
		await readdir(dir, { recursive: true, withFileTypes: true }),
		filter((entry) => entry.isFile()),
		map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name))),
	);
}

/**
 * Moves the item's missing files from the unpacked archive into the folder. An item the folder
 * lacks moves whole, so an interrupted run never leaves one half there; one it has gets each
 * missing file on its own.
 *   ["two-sum", ["two-sum/question.json", "two-sum/e16f.png"]], no tmp/leetcode/raw/two-sum
 *   → tmp/leetcode/raw.part/two-sum moves to tmp/leetcode/raw/two-sum
 */
async function moveMissing({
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
	/** An item the folder lacks, moved whole. */
	if (!existsSync(path.join(dir, item)))
		return rename(path.join(unpacked, item), path.join(dir, item));

	/** An item it has, given each missing file on its own. */
	await mapInSequence(files, (file) => moveInto({ from: unpacked, to: dir, file }));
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
	const archive = await downloadWithWrangler({ dir, key, remote });
	const unpacked = `${dir}${PART}`;
	await rm(unpacked, { recursive: true, force: true });
	await mkdir(unpacked, { recursive: true });
	await runProgram("tar", ["-xzf", archive, "-C", unpacked]);

	/** The files the folder lacks, moved in item by item: two-sum/question.json is two-sum's. */
	const files = await listFiles(unpacked);
	const missing = filter(files, (file) => !existsSync(path.join(dir, file)));
	const filesByItem = groupBy(missing, findItem);
	await mkdir(dir, { recursive: true });
	await mapInSequence(entries(filesByItem), ([item, itemFiles]) =>
		moveMissing({ unpacked, dir, item, files: itemFiles }),
	);

	/** What is left of the archive, removed. */
	await rm(unpacked, { recursive: true, force: true });
	await rm(archive, { force: true });
	return { added: missing.length, total: files.length };
}
