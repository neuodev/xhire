import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chunks, localState } from "@test/state";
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

	it("fails clearly when web has not made the bucket yet", async () => {
		const dir = mkdtempSync(path.join(tmpdir(), "r2dev-"));

		await expect(new Bucket({ dir, name: "xhire" }).get("a")).rejects.toThrow(
			"has 0 indexes, not one: run `pnpm web dev` and upload a file first",
		);
	});
});
