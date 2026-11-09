// @vitest-environment jsdom
import { gzippedTar } from "@test/tarball";
import type { QuestionCode } from "@xhire/db/schemas";
import { NextIntlClientProvider } from "next-intl";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AskedLines } from "@/components/applicants/application/lines";
import messages from "../../../../messages/en.json";

/** Lines 2 and 3 of the file served. */
const CODE: QuestionCode = { path: "src/a.ts", from: 2, to: 3 };

/** The answer for a repository not kept. */
const NOT_FOUND = 404;

/** The answer for a download that failed. */
const UNAVAILABLE = 503;

let host: HTMLElement;
let root: Root;

/** The lines drawn, the server answering by `answer`. */
function draw(answer: () => Response, code = CODE) {
	vi.stubGlobal("fetch", vi.fn(answer));
	root.render(
		<NextIntlClientProvider locale="en" messages={messages}>
			<AskedLines code={code} url="/head" />
		</NextIntlClientProvider>,
	);
}

/** Serves these files. */
function serves(files: Readonly<Record<string, string>>) {
	return () => new Response(gzippedTar(files));
}

/** Waits until the download settled: no skeleton is left. */
function settled() {
	return vi.waitFor(() => {
		expect(fetch).toHaveBeenCalled();
		expect(host.querySelector('[class*="animate"]')).toBeNull();
	});
}

beforeEach(() => {
	vi.stubGlobal("caches", {
		open: async () => ({ match: async () => undefined, put: async () => undefined }),
	});
	host = document.createElement("div");
	root = createRoot(host);
});

afterEach(() => {
	root.unmount();
	vi.unstubAllGlobals();
});

describe("AskedLines", () => {
	it("shows only the lines asked about, numbered as in their file", async () => {
		draw(serves({ "src/a.ts": "one\ntwo\nthree\nfour" }));
		await vi.waitFor(() => expect(host.querySelector("pre")?.textContent).toBe("two\nthree"));
		expect(host.textContent).toContain("src/a.ts:2-3");
		expect(host.querySelector("pre")?.previousElementSibling?.textContent).toBe("2\n3");
	});

	it("shows where they are for a repository not kept", async () => {
		draw(() => new Response(null, { status: NOT_FOUND }));
		await settled();
		expect(host.textContent).toContain("src/a.ts:2-3");
		expect(host.querySelector("pre")).toBeNull();
	});

	it("shows where they are when the download fails", async () => {
		draw(() => new Response(null, { status: UNAVAILABLE }));
		await settled();
		expect(host.querySelector("pre")).toBeNull();
	});

	it("shows where they are for a file not in the repository", async () => {
		draw(serves({ "src/b.ts": "one" }));
		await settled();
		expect(host.querySelector("pre")).toBeNull();
	});

	it("shows where they are for a file it cannot read as text", async () => {
		draw(serves({ "src/logo.png": "bytes" }), { path: "src/logo.png", from: 1, to: 1 });
		await settled();
		expect(host.textContent).toContain("src/logo.png:1");
		expect(host.querySelector("pre")).toBeNull();
	});

	it("shows where they are for lines the file does not have", async () => {
		draw(serves({ "src/a.ts": "one" }), { path: "src/a.ts", from: 5, to: 6 });
		await settled();
		expect(host.querySelector("pre")).toBeNull();
	});
});
