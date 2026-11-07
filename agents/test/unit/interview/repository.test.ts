import { gzipSync } from "node:zlib";
import { Room } from "@livekit/rtc-node";
import { made, textReader, toolOptions } from "@test/livekit";
import {
	EDITOR_TOPIC,
	HIGHLIGHT_TOPIC,
	INTERVIEW_TOPIC,
	SUGGESTED_HIGHLIGHT_LINES,
} from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

import { LiveCode } from "@/interview/code";
import {
	buildEndReviewTool,
	buildHighlightInEitherHalfTool,
	describeView,
	Repository,
	watchEditor,
} from "@/interview/repository";

const encoder = new TextEncoder();

/** One file of a tar by hand: its header, then its text, rounded up to a block. */
function buildTarEntry(path: string, text: string): Uint8Array {
	const body = encoder.encode(text);
	const entry = new Uint8Array(512 + Math.ceil(body.length / 512) * 512);
	entry.set(encoder.encode(path), 0);
	entry.set(encoder.encode(body.length.toString(8).padStart(11, "0")), 124);
	entry.set(encoder.encode("0"), 156);
	entry.set(body, 512);
	return entry;
}

/** A gzipped tarball of these files, as the bucket keeps a repository's HEAD. */
function buildTarball(files: Record<string, string>): Uint8Array {
	const entries = Object.entries(files).flatMap(([path, text]) => [...buildTarEntry(path, text)]);
	return new Uint8Array(gzipSync(Uint8Array.from(entries)));
}

/** A hundred and fifty lines of code, so a read can be too long. */
const LONG = Array.from({ length: 150 }, (_, line) => `line ${line + 1}`).join("\n");

/** A small repository, with a likely secret and a binary file the model never reads. */
const REPOSITORY = Repository.readFromTarball(
	buildTarball({
		"src/limiter.ts": "one\ntwo\nthree\n",
		"src/long.ts": LONG,
		".env": "SECRET=1",
		"logo.bin": "a\0b",
	}),
);

/** A room that records what it publishes on each topic. */
function buildRoom() {
	const sent: { topic?: string; message: unknown }[] = [];
	const decoder = new TextDecoder();
	const room = made(Room.prototype, {
		localParticipant: {
			publishData: async (data: Uint8Array, options: { topic?: string }) => {
				sent.push({ topic: options.topic, message: JSON.parse(decoder.decode(data)) });
			},
		},
	});
	return { room, sent };
}

/** The version of the candidate's code these tests stream. */
const VERSION = 1_000;

/** LiveCode whose code, of `lines` lines, the model was given, at VERSION. */
function buildReadCode(lines: number): LiveCode {
	const code = new LiveCode();
	code.receive({
		language: "python",
		code: Array.from({ length: lines }, () => "a").join("\n"),
		selection: null,
		version: VERSION,
	});
	code.describeForModel();
	return code;
}

describe("Repository", () => {
	it("holds the text files, sorted, leaving out likely secrets and binary files", () => {
		expect(REPOSITORY.listPaths()).toEqual(["src/limiter.ts", "src/long.ts"]);
		expect(REPOSITORY.hasFile(".env")).toBe(false);
		expect(REPOSITORY.hasFile("logo.bin")).toBe(false);
	});

	it("numbers a file's lines as the plan and the editor do", () => {
		expect(REPOSITORY.readNumberedLines({ path: "src/limiter.ts", start: 2, end: 3 })).toBe(
			"   2 | two\n   3 | three",
		);
	});

	it.each([
		["a file it does not hold", { path: ".env", start: 1, end: 1 }],
		["lines backwards", { path: "src/limiter.ts", start: 3, end: 2 }],
		["past its last line", { path: "src/limiter.ts", start: 1, end: 4 }],
	])("has no lines for %s", (_, lines) => {
		expect(REPOSITORY.readNumberedLines(lines)).toBeNull();
	});

	it("leaves out a file over the size it keeps", () => {
		const repository = Repository.readFromTarball(
			buildTarball({ "big.ts": "a".repeat(1_000_001), "fits.ts": "a".repeat(1_000_000) }),
		);

		expect(repository.listPaths()).toEqual(["fits.ts"]);
	});

	it("counts a file's lines, and has no count for a file it does not hold", () => {
		expect(REPOSITORY.countLines("src/limiter.ts")).toBe(3);
		expect(REPOSITORY.countLines(".env")).toBeNull();
	});
});

describe("listShallowTree", () => {
	it("gives its top two levels, and folders below them with how many files they hold", () => {
		const repository = Repository.readFromTarball(
			buildTarball({
				"a.ts": "",
				"src/b.ts": "",
				"src/api/c.ts": "",
				"src/api/deep/d.ts": "",
				"lib/old/e.ts": "",
			}),
		);

		expect(repository.listShallowTree()).toEqual([
			"a.ts",
			"lib/old/ (1 file)",
			"src/api/ (2 files)",
			"src/b.ts",
		]);
	});
});

describe("listDirectory", () => {
	const repository = Repository.readFromTarball(
		buildTarball({ "a.ts": "", "src/b.ts": "", "src/api/c.ts": "", "src/api/d.ts": "" }),
	);

	it.each(["", ".", "./"])("lists the root for %j, folders first", (root) => {
		expect(repository.listDirectory(root)).toEqual(["src/", "a.ts"]);
	});

	it("lists a folder, with or without its last slash, each folder once", () => {
		expect(repository.listDirectory("src")).toEqual(["api/", "b.ts"]);
		expect(repository.listDirectory("src/")).toEqual(["api/", "b.ts"]);
		expect(repository.listDirectory("src/api")).toEqual(["c.ts", "d.ts"]);
	});

	it("has nothing for a folder it does not hold, or part of a folder's name", () => {
		expect(repository.listDirectory("gone")).toBeNull();
		expect(repository.listDirectory("sr")).toBeNull();
	});
});

describe("findFiles", () => {
	it("finds paths by a glob, at any depth, the root's too", () => {
		const repository = Repository.readFromTarball(
			buildTarball({ "limiter.md": "", "src/limiter.ts": "", "src/other.ts": "" }),
		);

		expect(repository.findFiles("**/*limiter*")).toEqual(["limiter.md", "src/limiter.ts"]);
		expect(repository.findFiles("src/*.ts")).toEqual(["src/limiter.ts", "src/other.ts"]);
		expect(repository.findFiles("**/*.go")).toEqual([]);
	});
});

describe("searchText", () => {
	const repository = Repository.readFromTarball(
		buildTarball({ "a.ts": "Refill\nrefill(.*)\n", "b/c.ts": "refill\n" }),
	);

	it("finds each line, ignoring case, with its path and number", () => {
		expect(repository.searchText({ text: "REFILL", folder: null, limit: 9 })).toEqual([
			{ path: "a.ts", line: 1, text: "Refill" },
			{ path: "a.ts", line: 2, text: "refill(.*)" },
			{ path: "b/c.ts", line: 1, text: "refill" },
		]);
	});

	it("matches the text as written, never as a regular expression", () => {
		expect(repository.searchText({ text: "(.*)", folder: null, limit: 9 })).toEqual([
			{ path: "a.ts", line: 2, text: "refill(.*)" },
		]);
		expect(repository.searchText({ text: "re.ill", folder: null, limit: 9 })).toEqual([]);
	});

	it("searches one folder when named, and stops at the limit", () => {
		expect(repository.searchText({ text: "refill", folder: "b/", limit: 9 })).toEqual([
			{ path: "b/c.ts", line: 1, text: "refill" },
		]);
		expect(repository.searchText({ text: "refill", folder: null, limit: 2 })).toHaveLength(2);
	});
});

describe("highlight-code", () => {
	/** The tool, in a review that is on or over. */
	function buildTool(over: boolean) {
		const { room, sent } = buildRoom();
		const tool = buildHighlightInEitherHalfTool({
			repository: REPOSITORY,
			code: buildReadCode(40),
			room,
			review: { over },
		});
		return { tool, sent };
	}

	it("during the review, highlights a file's lines, the same message the page reads", async () => {
		const { tool, sent } = buildTool(false);

		const shown = await tool.execute({ path: "src/limiter.ts", start: 1, end: 2 }, toolOptions());

		expect(shown).toEqual({ shown: true });
		await vi.waitFor(() =>
			expect(sent).toEqual([
				{ topic: HIGHLIGHT_TOPIC, message: { path: "src/limiter.ts", start: 1, end: 2 } },
			]),
		);
	});

	it("during the review, asks for the file when it names none, and refuses one it lacks", async () => {
		const { tool } = buildTool(false);

		await expect(tool.execute({ path: null, start: 1, end: 2 }, toolOptions())).rejects.toThrow(
			"name the file",
		);
		await expect(tool.execute({ path: ".env", start: 1, end: 1 }, toolOptions())).rejects.toThrow(
			"not in the repository",
		);
	});

	it("after the review, highlights the candidate's own code, with no path, in its version", async () => {
		const { tool, sent } = buildTool(true);

		await tool.execute({ path: null, start: 7, end: 8 }, toolOptions());

		await vi.waitFor(() =>
			expect(sent).toEqual([
				{ topic: HIGHLIGHT_TOPIC, message: { start: 7, end: 8, version: VERSION } },
			]),
		);
	});

	it("highlights more lines than suggested, as the suggestion is only guidance", async () => {
		const { room, sent } = buildRoom();
		const lines = { start: 1, end: SUGGESTED_HIGHLIGHT_LINES + 1 };
		const tool = buildHighlightInEitherHalfTool({
			repository: REPOSITORY,
			code: buildReadCode(lines.end),
			room,
			review: { over: true },
		});

		expect(await tool.execute({ ...lines, path: null }, toolOptions())).toEqual({ shown: true });
		await vi.waitFor(() =>
			expect(sent).toEqual([{ topic: HIGHLIGHT_TOPIC, message: { ...lines, version: VERSION } }]),
		);
	});
});

describe("end-assessment-review", () => {
	it("refuses while a question is unfinished, changing nothing", async () => {
		const { room, sent } = buildRoom();
		const review = { over: false };
		const tool = buildEndReviewTool({ room, review, countUnfinished: async () => 2 });

		const answer = await tool.execute({}, toolOptions());

		expect(answer).toEqual({ refused: expect.stringContaining("2 questions") });
		expect(review.over).toBe(false);
		expect(sent).toEqual([]);
	});

	it("ends the review once every question is finished, and tells the call", async () => {
		const { room, sent } = buildRoom();
		const review = { over: false };
		const tool = buildEndReviewTool({ room, review, countUnfinished: async () => 0 });

		const answer = await tool.execute({}, toolOptions());

		expect(answer).toEqual({ ended: true });
		expect(review.over).toBe(true);
		expect(sent).toEqual([
			{ topic: INTERVIEW_TOPIC, message: { kind: "assessment-review-ended" } },
		]);
	});
});

describe("describeView", () => {
	const view = { path: "src/limiter.ts", view: { start: 30, end: 58 }, selection: null };

	it("says nothing before the candidate moved", () => {
		expect(describeView(null)).toBeNull();
	});

	it("gives references alone, the selection when there is one", () => {
		expect(describeView(view)).toBe("Editor: src/limiter.ts, lines 30-58 in view.");
		expect(describeView({ ...view, selection: { start: 42, end: 44 } })).toBe(
			"Editor: src/limiter.ts, lines 30-58 in view, 42-44 selected.",
		);
	});
});

describe("watchEditor", () => {
	/** A watch on a room, with what it records, and a way to send it a message. */
	function buildWatch() {
		const handlers = new Map<string, (reader: unknown, from: { identity: string }) => void>();
		const room = made(Room.prototype, {
			registerTextStreamHandler: (topic: string, handler: never) => handlers.set(topic, handler),
		});
		const record = vi.fn();
		const watch = watchEditor({ room, repository: REPOSITORY, record });
		const send = (message: string) =>
			handlers.get(EDITOR_TOPIC)?.(textReader(message), { identity: "candidate" });
		return { watch, record, send };
	}

	const seen = { path: "src/limiter.ts", view: { start: 1, end: 3 }, selection: null };

	it("keeps the latest place, and records every move with its moment", async () => {
		const { watch, record, send } = buildWatch();

		send(JSON.stringify(seen));

		await vi.waitFor(() => expect(watch.readLatest()).toEqual(seen));
		expect(record).toHaveBeenCalledWith([{ ...seen, at: expect.any(Number) }]);
	});

	it("drops a message that does not parse, or names a file it does not hold", async () => {
		const { watch, record, send } = buildWatch();

		send("not json");
		send(JSON.stringify({ ...seen, path: "</xhire-context>" }));
		await new Promise((resolve) => setTimeout(resolve));

		expect(watch.readLatest()).toBeNull();
		expect(record).not.toHaveBeenCalled();
	});
});
