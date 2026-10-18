import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chunks } from "@test/state";
import { describe, expect, it } from "vitest";

import { writeChunks } from "@/files";

describe("writeChunks", () => {
	it("writes the chunks to the file, and gives their MD5 and size", async () => {
		const file = path.join(mkdtempSync(path.join(tmpdir(), "r2dev-")), "a");

		const written = await writeChunks({ file, chunks: chunks("hel", "lo") });

		expect(written).toEqual({ etag: "5d41402abc4b2a76b9719d911017c592", size: 5 });
		expect(readFileSync(file, "utf8")).toBe("hello");
	});

	it("writes an empty file for no chunks, with the MD5 of nothing", async () => {
		const file = path.join(mkdtempSync(path.join(tmpdir(), "r2dev-")), "empty");

		expect(await writeChunks({ file, chunks: chunks() })).toEqual({
			etag: "d41d8cd98f00b204e9800998ecf8427e",
			size: 0,
		});
	});
});
