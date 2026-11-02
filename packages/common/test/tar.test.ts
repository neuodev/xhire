import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import { isBinary, readTarball } from "@/tar";

describe("isBinary", () => {
	it("is a file with a NUL byte, within what it probes", () => {
		expect(isBinary(new Uint8Array([104, 0, 105]))).toBe(true);
		expect(isBinary(new TextEncoder().encode("hi"))).toBe(false);
		expect(isBinary(new Uint8Array(9000).fill(97).fill(0, 8500, 8501))).toBe(false);
	});
});

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** The size of an entry's bytes as a header writes it: 5 → "00000000005". */
function writeOctalSize(size: number): string {
	return size.toString(8).padStart(11, "0");
}

/** One entry of a tar by hand: its header, then its text, rounded up to a block. */
function buildEntry({
	name,
	text,
	type,
	prefix = "",
}: {
	name: string;
	text: string;
	type: string;
	prefix?: string;
}): Uint8Array {
	const body = encoder.encode(text);
	const entry = new Uint8Array(512 + Math.ceil(body.length / 512) * 512);
	entry.set(encoder.encode(name), 0);
	entry.set(encoder.encode(writeOctalSize(body.length)), 124);
	entry.set(encoder.encode(type), 156);
	entry.set(encoder.encode(prefix), 345);
	entry.set(body, 512);
	return entry;
}

/**
 * A pax record, whose length counts its own digits:
 *   "path", "a.ts" → " path=a.ts\n" is 11, plus 2 digits → "13 path=a.ts\n"
 */
function buildPaxRecord(key: string, value: string): string {
	const body = ` ${key}=${value}\n`;
	const digits = String(body.length + String(body.length).length).length;
	return `${body.length + digits}${body}`;
}

/** The entries one after another, without the two empty blocks that may close them. */
function joinEntries(entries: Uint8Array[]): Uint8Array {
	return Uint8Array.from(entries.flatMap((entry) => [...entry]));
}

/** What a test reads of the files: their paths and text. */
function readTexts(tarball: Uint8Array) {
	return readTarball(tarball).map(({ path, bytes }) => [path, decoder.decode(bytes)]);
}

describe("readTarball", () => {
	it("reads every file with its bytes, across blocks", () => {
		const long = "a".repeat(513);
		const tarball = joinEntries([
			buildEntry({ name: "a.ts", text: long, type: "0" }),
			buildEntry({ name: "b.ts", text: "two", type: "\0" }),
		]);

		expect(readTexts(tarball)).toEqual([
			["a.ts", long],
			["b.ts", "two"],
		]);
	});

	it("leaves out folders, links and git's global header", () => {
		const tarball = joinEntries([
			buildEntry({ name: "pax_global_header", text: "52 comment=abc\n", type: "g" }),
			buildEntry({ name: "src/", text: "", type: "5" }),
			buildEntry({ name: "link", text: "", type: "2" }),
			buildEntry({ name: "src/a.ts", text: "one", type: "0" }),
		]);

		expect(readTexts(tarball)).toEqual([["src/a.ts", "one"]]);
	});

	it("joins a path split between the prefix and the name", () => {
		const tarball = buildEntry({ name: "a.ts", text: "one", type: "0", prefix: "deep/down" });

		expect(readTexts(tarball)).toEqual([["deep/down/a.ts", "one"]]);
	});

	it("takes a long path from the pax header before it, for that entry alone", () => {
		const path = `${"long/".repeat(30)}a.ts`;
		const records = `${buildPaxRecord("mtime", "1")}${buildPaxRecord("path", path)}`;
		const tarball = joinEntries([
			buildEntry({ name: "pax", text: records, type: "x" }),
			buildEntry({ name: "cut", text: "one", type: "0" }),
			buildEntry({ name: "b.ts", text: "two", type: "0" }),
		]);

		expect(readTexts(tarball)).toEqual([
			[path, "one"],
			["b.ts", "two"],
		]);
	});

	it("ignores a pax header that names no path", () => {
		const tarball = joinEntries([
			buildEntry({ name: "pax", text: "11 size=12\n", type: "x" }),
			buildEntry({ name: "a.ts", text: "one", type: "0" }),
		]);

		expect(readTexts(tarball)).toEqual([["a.ts", "one"]]);
	});

	it("stops at the empty blocks that close it, and at a tar with no bytes left", () => {
		const entry = buildEntry({ name: "a.ts", text: "one", type: "0" });

		expect(readTexts(joinEntries([entry, new Uint8Array(1024), entry]))).toEqual([["a.ts", "one"]]);
		expect(readTexts(entry)).toEqual([["a.ts", "one"]]);
		expect(readTexts(new Uint8Array(0))).toEqual([]);
	});

	it("takes a name that fills its field, with no NUL after it", () => {
		const name = "n".repeat(100);

		expect(readTexts(buildEntry({ name, text: "one", type: "0" }))).toEqual([[name, "one"]]);
	});

	it("reads what `git archive` really writes, a path past 100 characters among it", () => {
		const repository = mkdtempSync(join(tmpdir(), "repository-"));
		const git = (...args: string[]) =>
			execFileSync("git", args, {
				cwd: repository,
				maxBuffer: 10_000_000,
				env: {
					...process.env,
					GIT_AUTHOR_NAME: "t",
					GIT_AUTHOR_EMAIL: "t@xhire.net",
					GIT_COMMITTER_NAME: "t",
					GIT_COMMITTER_EMAIL: "t@xhire.net",
				},
			});
		/** One folder name too long to split at any slash: past the 100 a name holds. */
		const long = `${"x".repeat(120)}/a.ts`;
		for (const [path, text] of [
			["README.md", "# Limiter"],
			["src/limiter.ts", "export {};\n"],
			[long, "deep"],
		] as const) {
			mkdirSync(dirname(join(repository, path)), { recursive: true });
			writeFileSync(join(repository, path), text);
		}
		git("init", "-q");
		git("add", ".");
		git("commit", "-qm", "first");

		const tarball = new Uint8Array(git("archive", "--format=tar", "HEAD"));
		rmSync(repository, { recursive: true });

		expect(Object.fromEntries(readTexts(tarball))).toEqual({
			"README.md": "# Limiter",
			"src/limiter.ts": "export {};\n",
			[long]: "deep",
		});
	});
});
