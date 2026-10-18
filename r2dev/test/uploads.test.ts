import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chunks, collect } from "@test/state";
import { safe } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { S3Error } from "@/errors";
import { Uploads } from "@/uploads";

/** Uploads in a fresh scratch folder. */
function uploads(): { uploads: Uploads; dir: string } {
	const dir = mkdtempSync(path.join(tmpdir(), "r2dev-uploads-"));
	return { uploads: new Uploads(dir), dir };
}

describe("Uploads", () => {
	it("joins the parts in the order the completion lists them, then removes them", async () => {
		const { uploads: store, dir } = uploads();
		const id = await store.create({ key: "camera.webm", contentType: "video/webm" });
		await store.part({ id, number: 2, chunks: chunks(" world") });
		const etag = await store.part({ id, number: 1, chunks: chunks("hel", "lo") });

		const { key, contentType, chunks: joined } = store.complete({ id, numbers: [1, 2] });

		expect(etag).toBe("5d41402abc4b2a76b9719d911017c592");
		expect({ key, contentType }).toEqual({ key: "camera.webm", contentType: "video/webm" });
		expect(await collect(joined)).toBe("hello world");
		expect(existsSync(path.join(dir, id))).toBe(false);
	});

	it("refuses to complete with a part that never arrived", async () => {
		const { uploads: store } = uploads();
		const id = await store.create({ key: "a", contentType: null });
		await store.part({ id, number: 1, chunks: chunks("a") });

		const failure = safe(() => store.complete({ id, numbers: [1, 2] })).error();

		expect(failure).toBeInstanceOf(S3Error);
		expect(failure).toMatchObject({
			status: 400,
			code: "InvalidPart",
			message: `Part 2 of upload ${id} never arrived`,
		});
	});

	it("knows no upload it never created, nor one completed or aborted", async () => {
		const { uploads: store, dir } = uploads();
		const done = await store.create({ key: "a", contentType: null });
		store.complete({ id: done, numbers: [] });
		const dropped = await store.create({ key: "b", contentType: null });
		await store.part({ id: dropped, number: 1, chunks: chunks("b") });
		await store.abort(dropped);

		for (const id of ["never", done, dropped])
			await expect(store.part({ id, number: 1, chunks: chunks("x") })).rejects.toMatchObject({
				status: 404,
				code: "NoSuchUpload",
			});
		expect(existsSync(path.join(dir, dropped))).toBe(false);
	});
});
