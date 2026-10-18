import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { localState } from "@test/state";
import { describe, expect, it } from "vitest";

import { blobId, blobsDir, findIndex, readRow, writeRow } from "@/miniflare";

describe("blobId", () => {
	it("is 32 random bytes, then the time in ms over 16 hex digits", () => {
		const id = blobId(1_700_000_000_000);

		expect(id).toMatch(/^[0-9a-f]{64}0000018bcfe56800$/u);
		expect(blobId(1_700_000_000_000)).not.toBe(id);
	});
});

describe("blobsDir", () => {
	it("is the bucket's blobs folder in the state's r2/ folder", () => {
		expect(blobsDir({ dir: "/state/r2", bucket: "xhire" })).toBe("/state/r2/xhire/blobs");
	});
});

describe("findIndex", () => {
	it("finds the bucket's one index, next to Miniflare's metadata", async () => {
		const { dir, index } = localState("xhire");

		expect(await findIndex(dir)).toBe(index);
	});

	it("fails without an index, or with two", async () => {
		const empty = mkdtempSync(path.join(tmpdir(), "r2dev-"));
		const { dir, index } = localState("xhire");
		writeFileSync(path.join(path.dirname(index), "second.sqlite"), "");

		await expect(findIndex(empty)).rejects.toThrow("has 0 indexes, not one");
		await expect(findIndex(dir)).rejects.toThrow("has 2 indexes, not one");
	});
});

describe("readRow and writeRow", () => {
	it("write a row Miniflare reads, and read it back", () => {
		const { index } = localState("xhire");
		const row = { blobId: "b1", size: 5, etag: "5d41", contentType: "audio/ogg" };

		writeRow({ index, key: "a.ogg", uploaded: 0, ...row });

		expect(readRow({ index, key: "a.ogg" })).toEqual(row);
	});

	it("keep no content type when none was given", () => {
		const { index } = localState("xhire");

		writeRow({ index, key: "a", blobId: "b1", size: 1, etag: "e", uploaded: 0, contentType: null });

		expect(readRow({ index, key: "a" })).toMatchObject({ contentType: null });
	});

	it("read a key the bucket does not hold as null", () => {
		expect(readRow({ index: localState("xhire").index, key: "nothing" })).toBeNull();
	});
});
