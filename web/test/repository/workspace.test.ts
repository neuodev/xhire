import { describe, expect, it } from "vitest";

import {
	applyHighlight,
	buildWorkspace,
	closeTab,
	openFile,
	returnToHighlight,
	toggleFolder,
	type Workspace,
} from "@/repository/workspace";

/** A workspace with no file open. */
const EMPTY = buildWorkspace([]);

/** A workspace with these tabs open, on `active`. */
function buildOpen(tabs: string[], active: string): Workspace {
	return { ...EMPTY, tabs, active };
}

describe("buildWorkspace", () => {
	it("opens the README at the root, whatever its case, and nothing is highlighted", () => {
		expect(buildWorkspace(["src/a.ts", "ReadMe.md"])).toMatchObject({
			tabs: ["ReadMe.md"],
			active: "ReadMe.md",
			highlight: null,
		});
		expect(buildWorkspace(["readme"]).active).toBe("readme");
	});

	it("opens nothing with no README at the root", () => {
		expect(buildWorkspace(["docs/README.md"])).toMatchObject({ tabs: [], active: null });
		expect(buildWorkspace(["readmes.md"]).active).toBeNull();
	});
});

describe("openFile", () => {
	it("adds a tab once, puts it on screen, and opens the folders above it", () => {
		const opened = openFile(EMPTY, "src/lib/a.ts");
		const again = openFile(openFile(opened, "b.ts"), "src/lib/a.ts");

		expect(opened.tabs).toEqual(["src/lib/a.ts"]);
		expect(opened.expanded).toEqual(new Set(["src", "src/lib"]));
		expect(again).toMatchObject({ tabs: ["src/lib/a.ts", "b.ts"], active: "src/lib/a.ts" });
	});
});

describe("closeTab", () => {
	it.each<[string, string[], string, string, string[], string | null]>([
		["the one on screen: the one before", ["a", "b", "c"], "b", "b", ["a", "c"], "a"],
		["the first on screen: the one after", ["a", "b", "c"], "a", "a", ["b", "c"], "b"],
		["another: stays where it is", ["a", "b"], "a", "b", ["a"], "a"],
		["the last one: nothing on screen", ["a"], "a", "a", [], null],
	])("closing %s", (_, tabs, active, path, left, next) => {
		expect(closeTab(buildOpen(tabs, active), path)).toMatchObject({ tabs: left, active: next });
	});
});

describe("applyHighlight", () => {
	const lines = { path: "src/a.ts", start: 2, end: 4 };

	it("puts the agent's file on screen, whatever the candidate had open", () => {
		expect(applyHighlight(buildOpen(["b.ts"], "b.ts"), lines)).toMatchObject({
			tabs: ["b.ts", "src/a.ts"],
			active: "src/a.ts",
			highlight: lines,
		});
	});

	it("gives a new object each time, so the same lines move the viewer again", () => {
		const shown = applyHighlight(EMPTY, lines);

		expect(applyHighlight(shown, lines).highlight).not.toBe(shown.highlight);
	});
});

describe("returnToHighlight", () => {
	it("goes back to the agent's highlight after the candidate browsed away", () => {
		const shown = applyHighlight(EMPTY, { path: "src/a.ts", start: 2, end: 4 });
		const browsed = openFile(shown, "b.ts");

		const back = returnToHighlight(browsed);

		expect(back.active).toBe("src/a.ts");
		expect(back.highlight).not.toBe(browsed.highlight);
	});

	it("changes nothing when the agent has highlighted nothing", () => {
		expect(returnToHighlight(EMPTY)).toBe(EMPTY);
	});
});

describe("toggleFolder", () => {
	it("opens a closed folder and closes an open one", () => {
		const opened = toggleFolder(EMPTY, "src");

		expect(opened.expanded.has("src")).toBe(true);
		expect(toggleFolder(opened, "src").expanded.has("src")).toBe(false);
	});
});
