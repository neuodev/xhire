import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { emptyState, localState } from "@test/state";
import { describe, expect, it } from "vitest";

import {
	blobId,
	blobsDir,
	deleteRow,
	indexId,
	listRows,
	prepareBucket,
	readRow,
	writeRow,
} from "@/miniflare";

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

describe("indexId", () => {
	it("is the id workerd gives the bucket's Durable Object, as web's own index is named", () => {
		expect(indexId("xhire")).toBe(
			"e39e2211125323f4693c771e251b405f55c9ccaf565dba3b86b780f53950492e",
		);
		expect(indexId("other")).not.toBe(indexId("xhire"));
	});
});

describe("prepareBucket", () => {
	it("creates the index, with Miniflare's tables, and the blobs folder in an empty state", async () => {
		const dir = emptyState();

		const index = await prepareBucket({ dir, bucket: "xhire" });

		expect(index).toBe(path.join(dir, "miniflare-R2BucketObject", `${indexId("xhire")}.sqlite`));
		expect(existsSync(blobsDir({ dir, bucket: "xhire" }))).toBe(true);
		const tables = new DatabaseSync(index)
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
			.all();
		expect(tables).toEqual([
			{ name: "_mf_multipart_parts" },
			{ name: "_mf_multipart_uploads" },
			{ name: "_mf_objects" },
		]);
	});

	it("leaves a bucket web already uses as it is", async () => {
		const { dir, index } = localState("xhire");
		await writeRow({
			index,
			key: "cvs/a.pdf",
			blobId: "b1",
			size: 1,
			etag: "e",
			uploaded: 0,
			contentType: null,
		});

		expect(await prepareBucket({ dir, bucket: "xhire" })).toBe(index);
		expect(await readRow({ index, key: "cvs/a.pdf" })).toMatchObject({ blobId: "b1" });
	});
});

describe("listRows", () => {
	it("lists the keys under a prefix in byte order, and every key for an empty prefix", async () => {
		const { index } = localState("xhire");
		for (const key of ["temporal/b", "temporal/a", "temporal-other", "recordings/x"])
			await writeRow({
				index,
				key,
				blobId: key,
				size: 1,
				etag: "e",
				uploaded: 7,
				contentType: null,
			});

		expect(await listRows({ index, prefix: "temporal/" })).toEqual([
			{ key: "temporal/a", size: 1, etag: "e", uploaded: 7 },
			{ key: "temporal/b", size: 1, etag: "e", uploaded: 7 },
		]);
		expect((await listRows({ index, prefix: "" })).map(({ key }) => key)).toEqual([
			"recordings/x",
			"temporal-other",
			"temporal/a",
			"temporal/b",
		]);
	});
});

describe("readRow and writeRow", () => {
	it("write a row Miniflare reads, and read it back", async () => {
		const { index } = localState("xhire");
		const row = { blobId: "b1", size: 5, etag: "5d41", contentType: "audio/ogg" };

		await writeRow({ index, key: "a.ogg", uploaded: 0, ...row });

		expect(await readRow({ index, key: "a.ogg" })).toEqual(row);
	});

	it("keep no content type when none was given", async () => {
		const { index } = localState("xhire");

		await writeRow({
			index,
			key: "a",
			blobId: "b1",
			size: 1,
			etag: "e",
			uploaded: 0,
			contentType: null,
		});

		expect(await readRow({ index, key: "a" })).toMatchObject({ contentType: null });
	});

	it("read a key the bucket does not hold as null", async () => {
		expect(await readRow({ index: localState("xhire").index, key: "nothing" })).toBeNull();
	});
});

describe("deleteRow", () => {
	it("takes the key's row out, and leaves the others and a key never held alone", async () => {
		const { index } = localState("xhire");
		const row = { blobId: "b1", size: 1, etag: "e", uploaded: 0, contentType: null };
		await writeRow({ index, key: "a", ...row });
		await writeRow({ index, key: "b", ...row, blobId: "b2" });

		await deleteRow({ index, key: "a" });
		await deleteRow({ index, key: "nothing" });

		expect(await readRow({ index, key: "a" })).toBeNull();
		expect(await readRow({ index, key: "b" })).toMatchObject({ blobId: "b2" });
	});
});
