import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { readRepositoryView } from "@/repository/view";

/** A file of three short lines: line 1 at 0, line 2 at 2, line 3 at 4. */
const DOC = "a\nb\nc";

describe("readRepositoryView", () => {
	it("says which lines are in view, and that nothing is selected", () => {
		const state = EditorState.create({ doc: DOC });

		expect(
			readRepositoryView({ path: "a.ts", state, viewport: { from: 2, to: DOC.length } }),
		).toEqual({ path: "a.ts", view: { start: 2, end: 3 }, selection: null });
	});

	it("says which lines they selected, never their text", () => {
		const state = EditorState.create({ doc: DOC, selection: { anchor: 0, head: 3 } });

		const view = readRepositoryView({ path: "a.ts", state, viewport: { from: 0, to: DOC.length } });

		expect(view.selection).toEqual({ start: 1, end: 2 });
		expect(JSON.stringify(view)).not.toContain("b");
	});
});
