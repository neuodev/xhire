/**
 * Choosing which of a repository's files an assessment's reviewer reads: only readable ones, in
 * reading order, as many as fit in the characters the context allows.
 */
import { describe, expect, it } from "vitest";

import {
	CONTEXT_CHARACTERS,
	FILE_CHARACTERS,
	FILE_OVERHEAD_CHARACTERS,
} from "@/assessment/criteria";
import { cutFile, keepWhatFits, orderForReading, pack, readable } from "@/assessment/pack";
import { MAX_SAMPLE_BYTES } from "@/github/criteria";
import type { TreeFile } from "@/github/tree";

/** The paths of these files. */
function paths(files: readonly TreeFile[]): string[] {
	return files.map(({ path }) => path);
}

describe("readable", () => {
	it("reads their own files up to MAX_SAMPLE_BYTES, never a secret's", () => {
		const files = [
			{ path: "src/index.ts", bytes: MAX_SAMPLE_BYTES },
			{ path: "src/schema.sql", bytes: MAX_SAMPLE_BYTES + 1 },
			{ path: "node_modules/zod/index.js", bytes: 1_000 },
			{ path: "public/logo.png", bytes: 1_000 },
			{ path: ".env", bytes: 100 },
		];

		expect(paths(readable(files))).toEqual(["src/index.ts"]);
	});
});

describe("orderForReading", () => {
	it("puts the README, manifests, source, tests, then the rest, the shallowest first", () => {
		const files = [
			"docs/design.md",
			"test/index.test.ts",
			"src/api/refunds.ts",
			"src/index.ts",
			"package.json",
			"README.md",
		].map((path) => ({ path, bytes: 10 }));

		expect(orderForReading(files).map(({ path }) => path)).toEqual([
			"README.md",
			"package.json",
			"src/index.ts",
			"src/api/refunds.ts",
			"test/index.test.ts",
			"docs/design.md",
		]);
	});
});

describe("keepWhatFits", () => {
	it("keeps what fits in order, skipping one too large for a smaller one after it", () => {
		const kept = keepWhatFits({ items: [6, 5, 3], cost: (item) => item, limit: 10 });

		expect(kept).toEqual([6, 3]);
	});

	it("keeps an item that takes exactly what is left", () => {
		const kept = keepWhatFits({ items: [6, 4], cost: (item) => item, limit: 10 });

		expect(kept).toEqual([6, 4]);
	});
});

describe("pack", () => {
	it("reads the README, manifests, source, tests, then the rest, the shallowest first", () => {
		const files = [
			"docs/design.md",
			"test/index.test.ts",
			"src/api/refunds.ts",
			"src/index.ts",
			"package.json",
			"README.md",
		].map((path) => ({ path, bytes: 10 }));

		const { read, unread } = pack(files, CONTEXT_CHARACTERS);

		expect(paths(read)).toEqual([
			"README.md",
			"package.json",
			"src/index.ts",
			"src/api/refunds.ts",
			"test/index.test.ts",
			"docs/design.md",
		]);
		expect(unread).toBe(0);
	});

	it("reads as many whole as fit, by path, size and overhead, skipping one too large", () => {
		/**
		 * Each costs its path, its size and 15 of overhead: README.md 9 + 1,991 + 15 = 2,015,
		 * src/index.ts 12 + 9,000 + 15 = 9,027, src/db.ts 9 + 3,000 + 15 = 3,024. After the README,
		 * 7,985 are left: too few for src/index.ts, enough for src/db.ts.
		 */
		const files = [
			{ path: "README.md", bytes: 1_991 },
			{ path: "src/index.ts", bytes: 9_000 },
			{ path: "src/db.ts", bytes: 3_000 },
		];

		const { read, unread } = pack(files, 10_000);

		expect(paths(read)).toEqual(["README.md", "src/db.ts"]);
		expect(unread).toBe(1);
	});

	it("counts each file's overhead, so a file that fits only without it is left out", () => {
		const files = [{ path: "README.md", bytes: 1_000 }];

		/** README.md costs its 9 path characters, its 1,000 bytes and the overhead: 9 + 1,000 + 15. */
		expect(pack(files, 9 + 1_000 + FILE_OVERHEAD_CHARACTERS).unread).toBe(0);
		expect(pack(files, 9 + 1_000 + FILE_OVERHEAD_CHARACTERS - 1).unread).toBe(1);
	});

	it("counts a file longer than FILE_CHARACTERS as cut there", () => {
		const files = [{ path: "src/api.ts", bytes: FILE_CHARACTERS * 2 }];

		/** src/api.ts costs its 10 path characters, 20,000 cut characters and 15: 20,025 in all. */
		expect(pack(files, 10 + FILE_CHARACTERS + FILE_OVERHEAD_CHARACTERS).unread).toBe(0);
	});
});

describe("cutFile", () => {
	it("cuts a file's text at FILE_CHARACTERS, keeping its size", () => {
		const bytes = FILE_CHARACTERS + 1;
		const file = { path: "src/api.ts", text: "x".repeat(bytes), bytes };

		const cut = cutFile(file);

		expect(cut.text).toHaveLength(FILE_CHARACTERS);
		expect(cut.text.endsWith("…")).toBe(true);
		expect(cut.bytes).toBe(bytes);
		expect(cutFile({ ...file, text: "short" }).text).toBe("short");
	});
});
