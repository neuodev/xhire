import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
	GetObjectCommand,
	NoSuchKey,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { downloadArchive, uploadArchive } from "@/lib/archive";
import type { Bucket } from "@/lib/buckets";

/**
 * The bucket's objects by key, whether wrangler's download fails, the arguments wrangler was
 * last run with, and how long it runs on after writing the object, in milliseconds: what the
 * stand-ins for R2 and for wrangler below read and write.
 */
const state = vi.hoisted(
	(): {
		objects: Map<string, Uint8Array>;
		wranglerFails: boolean;
		wranglerArgs: string[];
		wranglerMs: number;
	} => ({
		objects: new Map(),
		wranglerFails: false,
		wranglerArgs: [],
		wranglerMs: 0,
	}),
);

/**
 * execFile as the archive runs it: tar for real, and wrangler's `r2 object get <bucket>/<key>
 * --file <path>` writing the bucket's object to the path and exiting state.wranglerMs later, or
 * failing as it does signed out.
 */
vi.mock("node:child_process", async (original) => {
	const real = await original<typeof import("node:child_process")>();
	return {
		...real,
		execFile: (
			file: string,
			args: string[],
			options: object,
			callback: (error: Error | null, stdout: string) => void,
		) => {
			const [script] = args;
			if (!script?.endsWith("wrangler.js")) return real.execFile(file, args, options, callback);
			state.wranglerArgs = args;
			const key = args.at(4)?.replace(/^xhire\//, "");
			const out = args.at(args.indexOf("--file") + 1);
			const object = key === undefined ? undefined : state.objects.get(key);
			if (state.wranglerFails || out === undefined || object === undefined)
				return callback(new Error("You are not authenticated"), "");
			import("node:fs").then(({ writeFileSync }) => {
				writeFileSync(out, object);
				setTimeout(() => callback(null, ""), state.wranglerMs);
			});
		},
	};
});

/** Runs tar for real, for the tests' own packing and unpacking. */
const tar = promisify(execFile);

/** The key the archive is kept under. */
const KEY = "questions/leetcode.tar.gz";

/** A bucket over state.objects: puts and gets as S3 answers them, NoSuchKey for a missing key. */
function fakeBucket(): Bucket {
	const client = new S3Client({ region: "auto" });
	vi.spyOn(client, "send").mockImplementation(async (command: unknown) => {
		if (command instanceof PutObjectCommand) {
			const { Key, Body } = command.input;
			if (Key === undefined || !(Body instanceof Uint8Array)) throw new Error("bad put");
			state.objects.set(Key, Body);
			return {};
		}
		if (command instanceof GetObjectCommand) {
			const object = command.input.Key && state.objects.get(command.input.Key);
			if (!object) throw new NoSuchKey({ message: "No object", $metadata: {} });
			return { Body: { transformToByteArray: async () => object } };
		}
		throw new Error("unexpected command");
	});
	return { name: "xhire", client };
}

/** Writes each file, relative to the folder, with its content. */
async function writeFiles(dir: string, files: Record<string, string>) {
	for (const [file, content] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
		await writeFile(path.join(dir, file), content);
	}
}

/** Every file under the folder and its content, by path relative to it. */
async function readFiles(dir: string): Promise<Record<string, string>> {
	const entries = await readdir(dir, { recursive: true, withFileTypes: true });
	const files = entries.filter((entry) => entry.isFile());
	const contents = await Promise.all(
		files.map(async (entry): Promise<[string, string]> => {
			const file = path.join(entry.parentPath, entry.name);
			return [path.relative(dir, file), await readFile(file, "utf8")];
		}),
	);
	return Object.fromEntries(contents);
}

/** The files the bucket's archive holds, unpacked into a folder of their own. */
async function archived(root: string): Promise<Record<string, string>> {
	const object = state.objects.get(KEY);
	if (object === undefined) throw new Error("the bucket has no archive");
	const into = path.join(root, "archived");
	await rm(into, { recursive: true, force: true });
	await mkdir(into, { recursive: true });
	await writeFile(path.join(root, "archived.tar.gz"), object);
	await tar("tar", ["-xzf", path.join(root, "archived.tar.gz"), "-C", into]);
	return readFiles(into);
}

let root: string;
let dir: string;

beforeEach(async () => {
	root = await mkdtemp(path.join(os.tmpdir(), "archive-"));
	dir = path.join(root, "raw");
	state.objects.clear();
	state.wranglerFails = false;
	state.wranglerArgs = [];
	state.wranglerMs = 0;
});

afterEach(async () => {
	vi.restoreAllMocks();
	await rm(root, { recursive: true, force: true });
});

describe("uploadArchive", () => {
	it("packs the files into a new archive before the first backup, leaving nothing on disk", async () => {
		await writeFiles(dir, { "two-sum/question.json": "{}", "two-sum/e16f.png": "png" });

		await uploadArchive({
			bucket: fakeBucket(),
			dir,
			files: ["two-sum/question.json", "two-sum/e16f.png"],
			key: KEY,
		});

		expect(await archived(root)).toEqual({
			"two-sum/question.json": "{}",
			"two-sum/e16f.png": "png",
		});
		expect(existsSync(`${dir}.tar.gz`)).toBe(false);
		expect(existsSync(`${dir}.part`)).toBe(false);
	});

	it("replaces the items this machine has and keeps the archive's others", async () => {
		const bucket = fakeBucket();
		await writeFiles(dir, {
			"two-sum/question.json": "old",
			"two-sum/old.png": "gone",
			"add-two-numbers/question.json": "kept",
		});
		await uploadArchive({
			bucket,
			dir,
			files: ["two-sum/question.json", "two-sum/old.png", "add-two-numbers/question.json"],
			key: KEY,
		});
		await rm(dir, { recursive: true });
		await writeFiles(dir, { "two-sum/question.json": "new" });

		await uploadArchive({ bucket, dir, files: ["two-sum/question.json"], key: KEY });

		expect(await archived(root)).toEqual({
			"two-sum/question.json": "new",
			"add-two-numbers/question.json": "kept",
		});
	});

	it("throws any failure to read the archive but its absence", async () => {
		const bucket = fakeBucket();
		const denied = new S3ServiceException({
			name: "AccessDenied",
			$fault: "client",
			$metadata: {},
			message: "Access Denied",
		});
		vi.spyOn(bucket.client, "send").mockRejectedValue(denied);
		await writeFiles(dir, { "two-sum/question.json": "{}" });

		const upload = uploadArchive({ bucket, dir, files: ["two-sum/question.json"], key: KEY });

		await expect(upload).rejects.toBe(denied);
	});

	it("throws when the bucket answers with no body", async () => {
		const bucket = fakeBucket();
		vi.spyOn(bucket.client, "send").mockImplementation(async () => ({}));
		await writeFiles(dir, { "two-sum/question.json": "{}" });

		const upload = uploadArchive({ bucket, dir, files: ["two-sum/question.json"], key: KEY });

		await expect(upload).rejects.toThrow(`the bucket sent no body for ${KEY}`);
	});
});

describe("downloadArchive", () => {
	/** What the download writes to stderr, its progress line, captured rather than printed. */
	let stderr: MockInstance<typeof process.stderr.write>;

	beforeEach(() => {
		stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	});

	/** A progress line, whole: the megabytes so far and their speed, ended. */
	const PROGRESS = /^downloading questions\/leetcode\.tar\.gz: \d+\.\d MB, \d+\.\d MB\/s\n$/;

	/** How long the stand-in wrangler runs for one line while it does, 1 s apart, in ms. */
	const ONE_LINE_MS = 1100;

	/** The size of an archive an interrupted run left behind, in bytes: 2 MB. */
	const LEFTOVER_BYTES = 2_000_000;

	/** The bucket's archive, holding two questions, as a backup from another machine leaves it. */
	async function backedUp() {
		const elsewhere = path.join(root, "elsewhere");
		const files = {
			"two-sum/question.json": "two-sum",
			"two-sum/e16f.png": "png",
			"add-two-numbers/question.json": "add-two-numbers",
		};
		await writeFiles(elsewhere, files);
		await uploadArchive({
			bucket: fakeBucket(),
			dir: elsewhere,
			files: Object.keys(files),
			key: KEY,
		});
	}

	it("adds the files the folder lacks, whole questions and single files, replacing none", async () => {
		await backedUp();
		await writeFiles(dir, { "two-sum/question.json": "mine" });

		const counts = await downloadArchive({ dir, key: KEY, remote: true });

		expect(counts).toEqual({ added: 2, total: 3 });
		expect(await readFiles(dir)).toEqual({
			"two-sum/question.json": "mine",
			"two-sum/e16f.png": "png",
			"add-two-numbers/question.json": "add-two-numbers",
		});
		expect(existsSync(`${dir}.tar.gz`)).toBe(false);
		expect(existsSync(`${dir}.part`)).toBe(false);
	});

	it("makes the folder on a first sync", async () => {
		await backedUp();

		const counts = await downloadArchive({ dir, key: KEY, remote: true });

		expect(counts).toEqual({ added: 3, total: 3 });
	});

	it("reads production's bucket with --remote", async () => {
		await backedUp();

		await downloadArchive({ dir, key: KEY, remote: true });

		expect(state.wranglerArgs).toContain("--remote");
		expect(state.wranglerArgs).not.toContain("--local");
	});

	it("reads the local bucket from web's wrangler state without --remote", async () => {
		await backedUp();

		await downloadArchive({ dir, key: KEY, remote: false });

		const persistTo = state.wranglerArgs.at(state.wranglerArgs.indexOf("--persist-to") + 1);
		expect(state.wranglerArgs).toContain("--local");
		expect(persistTo?.endsWith("web/.wrangler/state")).toBe(true);
	});

	it("prints the megabytes downloaded as a whole line every second, as turbo shows only those", async () => {
		await backedUp();
		state.wranglerMs = ONE_LINE_MS;

		await downloadArchive({ dir, key: KEY, remote: true });

		/** One line while wrangler runs, and the last one when it is done. */
		const writes = stderr.mock.calls.map(([chunk]) => String(chunk));
		expect(writes.length).toBeGreaterThanOrEqual(2);
		expect(writes.every((chunk) => PROGRESS.test(chunk))).toBe(true);
	});

	it("counts none of an archive an interrupted run left behind", async () => {
		await backedUp();
		await writeFile(`${dir}.tar.gz`, new Uint8Array(LEFTOVER_BYTES));
		state.wranglerFails = true;

		const sync = downloadArchive({ dir, key: KEY, remote: true });

		await expect(sync).rejects.toThrow(`could not download ${KEY}`);
		expect(stderr.mock.calls.map(([chunk]) => chunk)).toEqual([
			"downloading questions/leetcode.tar.gz: 0.0 MB, 0.0 MB/s\n",
		]);
	});

	it("says to sign in to wrangler when it cannot download from production", async () => {
		await backedUp();
		state.wranglerFails = true;

		const sync = downloadArchive({ dir, key: KEY, remote: true });

		await expect(sync).rejects.toThrow("pnpm --filter @xhire/web exec wrangler login");
	});

	it("says no local backup has written the archive when the local bucket lacks it", async () => {
		const sync = downloadArchive({ dir, key: KEY, remote: false });

		await expect(sync).rejects.toThrow(`could not download ${KEY} from the local bucket`);
	});
});
