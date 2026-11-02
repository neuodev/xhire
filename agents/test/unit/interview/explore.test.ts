import { gzipSync } from "node:zlib";
import { toolOptions } from "@test/livekit";
import { describe, expect, it } from "vitest";

import {
	buildFindFilesTool,
	buildListDirectoryTool,
	buildReadFileTool,
	buildSearchCodeTool,
} from "@/interview/explore";
import { Repository } from "@/interview/repository";

const encoder = new TextEncoder();

/** A gzipped tarball of these files, as the bucket keeps a repository's HEAD. */
function buildRepository(files: Record<string, string>): Repository {
	const entries = Object.entries(files).flatMap(([path, text]) => {
		const body = encoder.encode(text);
		const entry = new Uint8Array(512 + Math.ceil(body.length / 512) * 512);
		entry.set(encoder.encode(path), 0);
		entry.set(encoder.encode(body.length.toString(8).padStart(11, "0")), 124);
		entry.set(encoder.encode("0"), 156);
		entry.set(body, 512);
		return [...entry];
	});
	return Repository.readFromTarball(new Uint8Array(gzipSync(Uint8Array.from(entries))));
}

/** A hundred and fifty lines of code, so a read can be too long. */
const LONG = Array.from({ length: 150 }, (_, line) => `line ${line + 1}`).join("\n");

const REPOSITORY = buildRepository({
	"empty.ts": "",
	"src/limiter.ts": "one\ntwo\nthree\n",
	"src/long.ts": LONG,
});

describe("read-file", () => {
	const tool = buildReadFileTool(REPOSITORY);

	it("reads the lines asked for, saying how many the file has", async () => {
		const read = await tool.execute({ path: "src/limiter.ts", start: 2, end: 3 }, toolOptions());

		expect(read).toBe("src/limiter.ts, lines 2-3 of 3\n   2 | two\n   3 | three");
	});

	it("reads from the top, as far as 120 lines, when no lines are asked for", async () => {
		const read = await tool.execute({ path: "src/long.ts", start: null, end: null }, toolOptions());

		expect(read).toContain("src/long.ts, lines 1-120 of 150");
		expect(read).toContain("line 120");
		expect(read).not.toContain("line 121");
	});

	it("reads on from a line, to the end of a file shorter than 120 lines from there", async () => {
		const read = await tool.execute({ path: "src/long.ts", start: 140, end: null }, toolOptions());

		expect(read).toContain("lines 140-150 of 150");
	});

	it("says a file is empty", async () => {
		const read = await tool.execute({ path: "empty.ts", start: null, end: null }, toolOptions());

		expect(read).toBe("empty.ts is empty.");
	});

	it("names what is wrong with a path or lines it does not have", async () => {
		await expect(
			tool.execute({ path: "gone.ts", start: null, end: null }, toolOptions()),
		).rejects.toThrow("gone.ts is not in the repository");
		await expect(
			tool.execute({ path: "src/limiter.ts", start: 1, end: 9 }, toolOptions()),
		).rejects.toThrow("Invalid lines");
	});

	it("refuses more than 120 lines at once", async () => {
		await expect(
			tool.execute({ path: "src/long.ts", start: 1, end: 121 }, toolOptions()),
		).rejects.toThrow("at most 120");
	});
});

describe("list-directory", () => {
	it("lists a folder, and refuses one it does not hold", async () => {
		const tool = buildListDirectoryTool(REPOSITORY);

		expect(await tool.execute({ path: "." }, toolOptions())).toBe("src/\nempty.ts");
		await expect(tool.execute({ path: "gone" }, toolOptions())).rejects.toThrow("not a folder");
	});

	it("says when a folder holds more than it returns", async () => {
		const many = Object.fromEntries(
			Array.from({ length: 201 }, (_, index) => [`f${String(index).padStart(3, "0")}.ts`, ""]),
		);

		const listed = await buildListDirectoryTool(buildRepository(many)).execute(
			{ path: "." },
			toolOptions(),
		);

		expect(listed).toContain("(1 more: narrow this down)");
	});
});

describe("find-files", () => {
	const tool = buildFindFilesTool(REPOSITORY);

	it("finds paths by a glob", async () => {
		expect(await tool.execute({ pattern: "**/*limiter*" }, toolOptions())).toBe("src/limiter.ts");
	});

	it("says when nothing matches", async () => {
		expect(await tool.execute({ pattern: "**/*.go" }, toolOptions())).toBe(
			"No file matches **/*.go.",
		);
	});
});

describe("search-code", () => {
	it("gives each line with its path and number", async () => {
		const found = await buildSearchCodeTool(REPOSITORY).execute(
			{ text: "TWO", path: null },
			toolOptions(),
		);

		expect(found).toBe("src/limiter.ts:2: two");
	});

	it("searches one folder when named, and says when nothing holds the text", async () => {
		const tool = buildSearchCodeTool(REPOSITORY);

		expect(await tool.execute({ text: "two", path: "src" }, toolOptions())).toContain("two");
		expect(await tool.execute({ text: "two", path: "lib" }, toolOptions())).toBe(
			"No line holds two.",
		);
	});

	it("cuts a long line, as a minified file's is", async () => {
		const repository = buildRepository({ "a.min.js": `refill${"x".repeat(500)}` });

		const found = await buildSearchCodeTool(repository).execute(
			{ text: "refill", path: null },
			toolOptions(),
		);

		expect(String(found)).toHaveLength("a.min.js:1: ".length + 200);
	});

	it("says when more lines hold the text than it returns, and shows exactly the limit otherwise", async () => {
		const lines = (count: number) => Array.from({ length: count }, () => "refill").join("\n");
		const tool = (count: number) => buildSearchCodeTool(buildRepository({ "a.ts": lines(count) }));

		const over = await tool(51).execute({ text: "refill", path: null }, toolOptions());
		const exact = await tool(50).execute({ text: "refill", path: null }, toolOptions());

		expect(over).toContain("(more than 50: narrow this down)");
		expect(exact).not.toContain("narrow this down");
	});
});
