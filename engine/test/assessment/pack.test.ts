import { describe, expect, it } from "vitest";

import { FILE_OVERHEAD_CHARACTERS, STATE_CHARACTERS } from "@/assessment/criteria";
import { fileCharacters, pack, readable } from "@/assessment/pack";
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

describe("fileCharacters", () => {
	it("leaves the files what the instructions, rubric and tree do not take", () => {
		expect(fileCharacters({ instructions: "abc", rubric: ["de", "f"], paths: ["README.md"] })).toBe(
			STATE_CHARACTERS - 3 - 3 - 9,
		);
		expect(fileCharacters({ instructions: null, rubric: [], paths: [] })).toBe(STATE_CHARACTERS);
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

		const { read, unread } = pack(files, STATE_CHARACTERS);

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

		expect(pack(files, 9 + 1_000 + FILE_OVERHEAD_CHARACTERS).unread).toBe(0);
		expect(pack(files, 9 + 1_000 + FILE_OVERHEAD_CHARACTERS - 1).unread).toBe(1);
	});
});
