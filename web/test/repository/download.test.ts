import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadRepository } from "@/repository/download";

/** The route the lobby downloads from. */
const HEAD = "/c/applications/1/interview/technical/head";

/** A tar of one file, `a.ts` holding "one", gzipped as the bucket keeps it. */
function buildGzippedTar(): Uint8Array<ArrayBuffer> {
	const entry = new Uint8Array(1024);
	const encoder = new TextEncoder();
	entry.set(encoder.encode("a.ts"), 0);
	entry.set(encoder.encode("00000000003"), 124);
	entry.set(encoder.encode("0"), 156);
	entry.set(encoder.encode("one"), 512);
	return Uint8Array.from(gzipSync(entry));
}

/** A stand-in for the Cache API, which Node does not have. */
function stubCaches(): Map<string, Response> {
	const kept = new Map<string, Response>();
	vi.stubGlobal("caches", {
		open: async () => ({
			match: async (url: string) => kept.get(url)?.clone(),
			put: async (url: string, response: Response) => {
				kept.set(url, response);
			},
		}),
	});
	return kept;
}

/** The files as a test reads them: their paths and text. */
function readTexts(files: Awaited<ReturnType<typeof downloadRepository>>) {
	return files?.map(({ path, bytes }) => [path, new TextDecoder().decode(bytes)]);
}

describe("downloadRepository", () => {
	let kept: Map<string, Response>;

	beforeEach(() => {
		kept = stubCaches();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("downloads the tarball, unpacks it, and keeps it for a rejoin", async () => {
		const fetch = vi.fn(async () => new Response(buildGzippedTar()));
		vi.stubGlobal("fetch", fetch);

		const first = await downloadRepository(HEAD);
		const second = await downloadRepository(HEAD);

		expect(readTexts(first)).toEqual([["a.ts", "one"]]);
		expect(readTexts(second)).toEqual([["a.ts", "one"]]);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(kept.has(HEAD)).toBe(true);
	});

	it("gives null when the interview has no repository, keeping nothing", async () => {
		vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));

		expect(await downloadRepository(HEAD)).toBeNull();
		expect(kept.size).toBe(0);
	});

	it("fails on any other failed answer, keeping nothing, so a retry downloads it again", async () => {
		vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));

		await expect(downloadRepository(HEAD)).rejects.toThrow("503");
		expect(kept.size).toBe(0);
	});

	it("fails on an answer with no body", async () => {
		vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));

		await expect(downloadRepository(HEAD)).rejects.toThrow("no body");
	});
});
