import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { chunks, emptyState, localState } from "@test/state";
import { describe, expect, it } from "vitest";

import { Bucket } from "@/bucket";

const md5 = (text: string) => createHash("md5").update(text).digest("hex");

describe("Bucket", () => {
	it("stores an object as Miniflare does, and reads it back", async () => {
		const { dir, index } = localState("xhire");
		const bucket = new Bucket({ dir, name: "xhire" });

		const stored = await bucket.put({
			key: "recordings/a/audio.ogg",
			chunks: chunks("OggS", "…"),
			contentType: "audio/ogg",
		});
		const found = await bucket.get("recordings/a/audio.ogg");
		if (found === null) throw new Error("The object was not stored");

		expect(stored).toEqual({ etag: md5("OggS…"), size: Buffer.byteLength("OggS…") });
		expect(found).toMatchObject({ ...stored, contentType: "audio/ogg" });
		expect(readFileSync(found.file, "utf8")).toBe("OggS…");
		const row = new DatabaseSync(index)
			.prepare("SELECT http_metadata FROM _mf_objects WHERE key = ?")
			.get("recordings/a/audio.ogg");
		expect(row).toEqual({ http_metadata: '{"contentType":"audio/ogg"}' });
	});

	it("replaces an object, and removes the old blob", async () => {
		const { dir, blobs } = localState("xhire");
		const bucket = new Bucket({ dir, name: "xhire" });

		await bucket.put({ key: "a.txt", chunks: chunks("one"), contentType: null });
		await bucket.put({ key: "a.txt", chunks: chunks("two"), contentType: null });

		expect(blobs()).toHaveLength(1);
		expect(await bucket.get("a.txt")).toMatchObject({ etag: md5("two"), contentType: null });
	});

	it("deletes an object: its row and its blob, and a key it does not hold is no error", async () => {
		const { dir, blobs } = localState("xhire");
		const bucket = new Bucket({ dir, name: "xhire" });
		await bucket.put({ key: "a.txt", chunks: chunks("one"), contentType: null });
		await bucket.put({ key: "b.txt", chunks: chunks("two"), contentType: null });

		await bucket.delete("a.txt");
		await bucket.delete("nothing");

		expect(await bucket.get("a.txt")).toBeNull();
		expect(await bucket.get("b.txt")).toMatchObject({ etag: md5("two") });
		expect(blobs()).toHaveLength(1);
	});

	it("reads a key it does not hold as null", async () => {
		const { dir } = localState("xhire");

		expect(await new Bucket({ dir, name: "xhire" }).get("nothing")).toBeNull();
	});

	it("refuses an object Miniflare stored in parts, which has no single blob", async () => {
		const { dir, index } = localState("xhire");
		new DatabaseSync(index)
			.prepare("INSERT INTO _mf_objects VALUES ('big', NULL, 'v1', 1, 'e', 0, '{}', '{}', '{}')")
			.run();

		await expect(new Bucket({ dir, name: "xhire" }).get("big")).rejects.toThrow(
			"stored in parts by Miniflare",
		);
	});

	it("deletes an object Miniflare stored in parts: its row, as it has no blob of its own", async () => {
		const { dir, index, blobs } = localState("xhire");
		const bucket = new Bucket({ dir, name: "xhire" });
		await bucket.put({ key: "a.txt", chunks: chunks("one"), contentType: null });
		new DatabaseSync(index)
			.prepare("INSERT INTO _mf_objects VALUES ('big', NULL, 'v1', 1, 'e', 0, '{}', '{}', '{}')")
			.run();

		await bucket.delete("big");

		expect(await bucket.get("big")).toBeNull();
		expect(await bucket.get("a.txt")).toMatchObject({ etag: md5("one") });
		expect(blobs()).toHaveLength(1);
	});

	it("lists the objects under a prefix", async () => {
		const { dir } = localState("xhire");
		const bucket = new Bucket({ dir, name: "xhire" });
		await bucket.put({ key: "temporal/a", chunks: chunks("a"), contentType: null });
		await bucket.put({ key: "recordings/b", chunks: chunks("b"), contentType: null });

		const listed = await bucket.list("temporal/");

		expect(listed.map(({ key }) => key)).toEqual(["temporal/a"]);
	});

	it("makes the bucket itself on a fresh checkout, before web has stored anything", async () => {
		const bucket = new Bucket({ dir: emptyState(), name: "xhire" });

		expect(await bucket.get("a")).toBeNull();
		await bucket.put({ key: "a", chunks: chunks("hello"), contentType: null });
		expect(await bucket.get("a")).toMatchObject({ etag: md5("hello") });
	});
});
