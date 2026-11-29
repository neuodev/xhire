// @vitest-environment jsdom
import { gzippedTar } from "@test/tarball";
import { NextIntlClientProvider } from "next-intl";
import { Activity } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SubmissionCode } from "@/components/applicants/application/submission";
import messages from "../../../../messages/en.json";

/** Next's server guard, which the editors' actions load; none runs here. */
vi.mock("server-only", () => ({}));

/** Go's colouring fails to fetch, for the one repository that needs it. */
vi.mock("@codemirror/legacy-modes/mode/go", () => {
	throw new Error("offline");
});

/** How long the viewer may take to appear, in ms, its chunk already loaded (beforeAll). */
const WAIT_MS = 4000;

/**
 * Loads the editors' chunk once, before any test: the page loads it on first use, and on a busy
 * machine that first load alone can outlast WAIT_MS, so a test's wait covers drawing the view only.
 */
beforeAll(async () => {
	await import("@/components/call/editors");
});

/** What the code view says when something failed. */
const FAILED = "We couldn't load the code.";

/** What shows with no repository kept. */
const MISSING = "nothing kept";

/** A repository with a README open at first, and a file in a folder. */
const REPOSITORY = { "README.md": "# Limiter", "src/a.ts": "one" };

let host: HTMLElement;
let root: Root;

/** The view drawn, shown or hidden as a part of the page is. */
function draw(shown = true) {
	root.render(
		<NextIntlClientProvider locale="en" messages={messages}>
			<Activity mode={shown ? "visible" : "hidden"}>
				<SubmissionCode url="/head" rail="the rail" missing={MISSING} />
			</Activity>
		</NextIntlClientProvider>,
	);
}

/** Waits until the view says `text`. */
function sees(text: string) {
	return vi.waitFor(() => expect(host.textContent).toContain(text), { timeout: WAIT_MS });
}

/** The server answers each download by `answer`. */
function serve(answer: () => Promise<Response> | Response) {
	vi.stubGlobal("fetch", vi.fn(answer));
}

/** Serves these files. */
function serveFiles(files: Readonly<Record<string, string>>) {
	serve(() => new Response(gzippedTar(files)));
}

/** A control by what it reads or is named. */
function button(name: string): HTMLButtonElement {
	const found = [...host.querySelectorAll("button")].find(
		(item) => item.textContent === name || item.getAttribute("aria-label")?.includes(name),
	);
	if (found === undefined) throw new Error(`No button "${name}"`);
	return found;
}

/** A stand-in for the Cache API, which keeps nothing, whose openings a test counts. */
const open = vi.fn(async () => ({ match: async () => undefined, put: async () => undefined }));

beforeEach(() => {
	open.mockClear();
	vi.stubGlobal("caches", { open });
	Range.prototype.getClientRects = () => document.createElement("div").getClientRects();
	host = document.createElement("div");
	root = createRoot(host);
});

afterEach(() => {
	root.unmount();
	vi.unstubAllGlobals();
});

describe("SubmissionCode", () => {
	it("draws the panes' skeleton beside the rail while the repository comes", async () => {
		serve(() => new Promise(() => undefined));
		draw();
		await sees("the rail");
		expect(host.querySelector('[role="status"]')).not.toBeNull();
	});

	it("says what's missing when no repository is kept", async () => {
		serve(() => new Response(null, { status: 404 }));
		draw();
		await sees(MISSING);
	});

	it("says it failed, and a retry downloads it again", async () => {
		serve(() => new Response(null, { status: 503 }));
		draw();
		await sees(FAILED);

		serveFiles(REPOSITORY);
		button("Try again").click();
		await sees("README.md");
		expect(host.textContent).not.toContain(FAILED);
	});

	it("says it failed when the viewer can't load", async () => {
		serveFiles({ "main.go": "package main" });
		draw();
		await sees(FAILED);
	});

	it("opens the README, and browses the tree and tabs", async () => {
		serveFiles(REPOSITORY);
		draw();
		await sees("README.md");

		button("src").click();
		await sees("a.ts");

		button("Close README.md").click();
		await vi.waitFor(() => expect(host.querySelector(".cm-editor")).toBeNull());
	});

	it("doesn't download it again when the part is left and opened", async () => {
		serveFiles(REPOSITORY);
		draw();
		await sees("README.md");
		const opened = open.mock.calls.length;

		draw(false);
		draw(true);
		await sees("README.md");
		await new Promise((resolve) => setTimeout(resolve));

		expect(open.mock.calls.length).toBe(opened);
	});
});
