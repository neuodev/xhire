import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
	CopyObjectCommand,
	DeleteObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import type { BucketName } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import {
	type Bucket,
	chooseBuckets,
	copyBetween,
	copyToCopies,
	listEtags,
	mapInPool,
	uploadChanged,
} from "@/lib/buckets";

/** An object as the fake R2 keeps it: its content, its ETag (the content's MD5), and its type. */
type Stored = { body: string; etag: string; type?: string };

/** The fake R2's objects, by bucket and key, which every bucket below reads and writes. */
const objectsByBucket = new Map<string, Map<string, Stored>>();

/** Objects listed with a key or ETag missing, by bucket, as a malformed listing would send them. */
const malformedByBucket = new Map<string, { Key?: string; ETag?: string }[]>();

/** The MD5 of the content, in hex: S3's ETag for an object put whole. */
function md5(body: string): string {
	return createHash("md5").update(body).digest("hex");
}

/** The bucket's objects in the fake R2, made empty the first time it is asked for. */
function objectsOf(name: string): Map<string, Stored> {
	const objects = objectsByBucket.get(name) ?? new Map<string, Stored>();
	objectsByBucket.set(name, objects);
	return objects;
}

/** Puts an object in the fake R2, as a whole put leaves it. */
function store({
	bucket,
	key,
	body,
	type,
}: {
	bucket: string;
	key: string;
	body: string;
	type?: string;
}) {
	objectsOf(bucket).set(key, { body, etag: md5(body), type });
}

/** The bucket's objects' content, by key. */
function contents(bucket: string): Record<string, string> {
	return Object.fromEntries([...objectsOf(bucket)].map(([key, stored]) => [key, stored.body]));
}

/**
 * A copy source as S3 names it, `<bucket>/<key>` with each part of the key URL-encoded, read back:
 *   "xhire/questions/a%20b.png" → { bucket: "xhire", key: "questions/a b.png" }
 */
function readSource(source: string): { bucket: string; key: string } {
	const [bucket, ...parts] = source.split("/");
	return { bucket, key: parts.map(decodeURIComponent).join("/") };
}

/**
 * The command, answered as R2 does over the fake R2's objects in the bucket: a listing of a
 * prefix on one page, with no objects at all when it holds none; a put; a copy from any bucket;
 * a delete.
 */
async function answer(name: string, command: unknown) {
	const objects = objectsOf(name);
	if (command instanceof ListObjectsV2Command) {
		const prefix = command.input.Prefix ?? "";
		const listed = [...objects]
			.filter(([key]) => key.startsWith(prefix))
			.map(([key, stored]) => ({ Key: key, ETag: `"${stored.etag}"` }));
		const all = [...listed, ...(malformedByBucket.get(name) ?? [])];
		if (all.length === 0) return { IsTruncated: false };
		return { Contents: all, IsTruncated: false };
	}
	if (command instanceof PutObjectCommand) {
		const { Key, Body, ContentType } = command.input;
		if (Key === undefined || !(Body instanceof Buffer)) throw new Error("bad put");
		store({ bucket: name, key: Key, body: Body.toString(), type: ContentType });
		return {};
	}
	if (command instanceof CopyObjectCommand) {
		const { Key, CopySource } = command.input;
		if (Key === undefined || CopySource === undefined) throw new Error("bad copy");
		const source = readSource(CopySource);
		const stored = objectsOf(source.bucket).get(source.key);
		if (stored === undefined) throw new Error(`no ${CopySource}`);
		objects.set(Key, { ...stored });
		return {};
	}
	if (command instanceof DeleteObjectCommand) {
		objects.delete(command.input.Key ?? "");
		return {};
	}
	throw new Error("unexpected command");
}

/** A bucket in the fake R2. */
function fakeBucket(name: BucketName): Bucket {
	const client = new S3Client({ region: "auto" });
	vi.spyOn(client, "send").mockImplementation((command: unknown) => answer(name, command));
	return { name, client };
}

/** Writes each file, relative to the folder, with its content. */
async function writeFiles(dir: string, files: Record<string, string>) {
	for (const [file, content] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
		await writeFile(path.join(dir, file), content);
	}
}

let dir: string;
let log: MockInstance;

beforeEach(async () => {
	dir = await mkdtemp(path.join(os.tmpdir(), "buckets-"));
	objectsByBucket.clear();
	malformedByBucket.clear();
	log = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	await rm(dir, { recursive: true, force: true });
});

describe("chooseBuckets", () => {
	it("is main's local bucket alone, on r2dev, for r2dev's keys", async () => {
		vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");

		const buckets = chooseBuckets();

		expect(buckets.main.name).toBe("xhire");
		expect((await buckets.main.client.config.endpoint?.())?.hostname).toBe("localhost");
		expect(buckets.copies).toEqual([]);
	});

	it("is main's bucket and preview's as its copy, on R2, for an R2 token's keys", async () => {
		vi.stubEnv("R2_ACCESS_KEY_ID", "a1b2");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "9f8e");

		const buckets = chooseBuckets();

		expect(buckets.main.name).toBe("xhire");
		expect((await buckets.main.client.config.endpoint?.())?.hostname).toMatch(
			/\.r2\.cloudflarestorage\.com$/,
		);
		expect(buckets.copies.map((copy) => copy.name)).toEqual(["xhire-preview"]);
	});
});

describe("listEtags", () => {
	it("is each object's ETag, unquoted, by its key, under the prefix alone", async () => {
		store({ bucket: "xhire", key: "questions/leetcode/two-sum/question.json", body: "{}" });
		store({ bucket: "xhire", key: "cvs/1/2.pdf", body: "pdf" });

		const etagByKey = await listEtags(fakeBucket("xhire"), "questions/leetcode/");

		expect(etagByKey).toEqual({ "questions/leetcode/two-sum/question.json": md5("{}") });
	});

	it("is empty for a prefix holding nothing, and skips an object listed without a key or ETag", async () => {
		malformedByBucket.set("xhire", [{ Key: "questions/leetcode/a.json" }, { ETag: '"5d41"' }]);

		expect(await listEtags(fakeBucket("xhire"), "questions/leetcode/")).toEqual({});
		malformedByBucket.clear();
		expect(await listEtags(fakeBucket("xhire"), "questions/leetcode/")).toEqual({});
	});
});

describe("mapInPool", () => {
	it("gives the results in the items' order, whatever order they end in", async () => {
		const lengths = await mapInPool(["ccc", "a", "bb"], async (slug) => {
			await new Promise((resolve) => setTimeout(resolve, slug.length));
			return slug.length;
		});

		expect(lengths).toEqual([3, 1, 2]);
	});

	it("runs 50 at a time, starting the next the moment one ends", async () => {
		let running = 0;
		let most = 0;
		const started: number[] = [];

		await mapInPool(
			Array.from({ length: 60 }, (_, index) => index),
			async (index) => {
				running += 1;
				most = Math.max(most, running);
				started.push(index);
				await new Promise((resolve) => setTimeout(resolve, index === 0 ? 50 : 1));
				running -= 1;
			},
		);

		expect(most).toBe(50);
		expect(started).toHaveLength(60);
	});
});

describe("uploadChanged", () => {
	it("uploads only the files the bucket lacks or holds with other content", async () => {
		await writeFiles(dir, {
			"two-sum/question.json": "same",
			"two-sum/a.png": "new",
			"b/q.json": "v2",
		});
		store({ bucket: "xhire", key: "questions/leetcode/two-sum/question.json", body: "same" });
		store({ bucket: "xhire", key: "questions/leetcode/b/q.json", body: "v1" });
		const bucket = fakeBucket("xhire");
		const uploaded: string[] = [];

		await uploadChanged({
			bucket,
			prefix: "questions/leetcode",
			dir,
			files: ["two-sum/question.json", "two-sum/a.png", "b/q.json"],
			upload: async (file) => {
				uploaded.push(file);
			},
		});

		expect(uploaded.sort()).toEqual(["b/q.json", "two-sum/a.png"]);
		expect(log).toHaveBeenCalledWith("2 of 3 files changed in xhire");
		expect(log).toHaveBeenCalledWith("uploaded 2 of 2");
	});

	it("prints a line every 200 uploads and one once all are up", async () => {
		const files = Array.from({ length: 201 }, (_, index) => `q${index}/question.json`);
		await writeFiles(dir, Object.fromEntries(files.map((file) => [file, file])));

		await uploadChanged({
			bucket: fakeBucket("xhire"),
			prefix: "questions/leetcode",
			dir,
			files,
			upload: async () => {},
		});

		expect(log.mock.calls).toEqual([
			["201 of 201 files changed in xhire"],
			["uploaded 200 of 201"],
			["uploaded 201 of 201"],
		]);
	});

	it("uploads nothing when nothing changed", async () => {
		await writeFiles(dir, { "two-sum/question.json": "same" });
		store({ bucket: "xhire", key: "questions/leetcode/two-sum/question.json", body: "same" });
		const upload = vi.fn(async () => {});

		await uploadChanged({
			bucket: fakeBucket("xhire"),
			prefix: "questions/leetcode",
			dir,
			files: ["two-sum/question.json"],
			upload,
		});

		expect(upload).not.toHaveBeenCalled();
		expect(log.mock.calls).toEqual([["0 of 1 files changed in xhire"]]);
	});
});

describe("copyBetween", () => {
	it("copies what the copy lacks or holds otherwise, type and all, and deletes what main lacks", async () => {
		store({ bucket: "xhire", key: "q/a b.png", body: "a", type: "image/png" });
		store({ bucket: "xhire", key: "q/b.json", body: "b" });
		store({ bucket: "xhire", key: "q/d.json", body: "d2" });
		store({ bucket: "xhire", key: "cvs/1.pdf", body: "cv" });
		store({ bucket: "xhire-preview", key: "q/b.json", body: "b" });
		store({ bucket: "xhire-preview", key: "q/c.json", body: "c" });
		store({ bucket: "xhire-preview", key: "q/d.json", body: "d1" });
		store({ bucket: "xhire-preview", key: "other/e.json", body: "e" });

		await copyBetween({ from: fakeBucket("xhire"), to: fakeBucket("xhire-preview"), prefix: "q/" });

		expect(contents("xhire-preview")).toEqual({
			"q/a b.png": "a",
			"q/b.json": "b",
			"q/d.json": "d2",
			"other/e.json": "e",
		});
		expect(objectsOf("xhire-preview").get("q/a b.png")?.type).toBe("image/png");
		expect(log).toHaveBeenCalledWith("copied 2 and deleted 1 under q/ in xhire-preview");
	});
});

describe("copyToCopies", () => {
	it("gives every copy main's objects under each prefix, an archive's key whole among them", async () => {
		store({ bucket: "xhire", key: "questions/leetcode/two-sum/question.json", body: "{}" });
		store({ bucket: "xhire", key: "questions/leetcode.tar.gz", body: "tar" });
		store({ bucket: "xhire", key: "cvs/1.pdf", body: "cv" });

		await copyToCopies({
			buckets: { main: fakeBucket("xhire"), copies: [fakeBucket("xhire-preview")] },
			prefixes: ["questions/leetcode/", "questions/leetcode.tar.gz"],
		});

		expect(contents("xhire-preview")).toEqual({
			"questions/leetcode/two-sum/question.json": "{}",
			"questions/leetcode.tar.gz": "tar",
		});
	});

	it("copies nothing when main's bucket has no copies, as locally", async () => {
		store({ bucket: "xhire", key: "questions/leetcode.tar.gz", body: "tar" });

		await copyToCopies({
			buckets: { main: fakeBucket("xhire"), copies: [] },
			prefixes: ["questions/leetcode.tar.gz"],
		});

		expect(log).not.toHaveBeenCalled();
	});
});
