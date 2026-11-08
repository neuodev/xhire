// @vitest-environment jsdom
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useRepositoryWorkspace } from "@/components/call/repository/workspace";

/** A repository with a README and a source file. */
const FILES = [
	{ path: "README.md", bytes: new Uint8Array() },
	{ path: "a.ts", bytes: new Uint8Array() },
];

/** The hook's latest answer in each test. */
const seen: { now?: ReturnType<typeof useRepositoryWorkspace> } = {};

/** Draws nothing, and notes what the hook answers. */
function Probe() {
	seen.now = useRepositoryWorkspace(FILES);
	return null;
}

/** Waits until the file on screen is at `path`; null for none. */
function shows(path: string | null) {
	return vi.waitFor(() => expect(seen.now?.active?.path ?? null).toBe(path));
}

beforeEach(() => {
	delete seen.now;
	createRoot(document.createElement("div")).render(<Probe />);
});

describe("useRepositoryWorkspace", () => {
	it("starts on the README", async () => {
		await shows("README.md");
	});

	it("shows the file opened", async () => {
		await shows("README.md");
		seen.now?.open("a.ts");
		await shows("a.ts");
	});

	it("shows nothing for a path the repository doesn't have", async () => {
		await shows("README.md");
		seen.now?.open("gone.ts");
		await shows(null);
	});
});
