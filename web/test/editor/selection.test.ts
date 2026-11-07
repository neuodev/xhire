import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { readSelectedLines } from "@/editor/selection";

/** A file of three short lines: line 1 at 0, line 2 at 2, line 3 at 4. */
const DOC = "a\nb\nc";

describe("readSelectedLines", () => {
	it("gives the lines a selection spans, from its first to its last", () => {
		const state = EditorState.create({ doc: DOC, selection: { anchor: 0, head: 3 } });

		expect(readSelectedLines(state)).toEqual({ start: 1, end: 2 });
	});

	it("gives one line for part of a line", () => {
		const state = EditorState.create({ doc: "abc", selection: { anchor: 1, head: 2 } });

		expect(readSelectedLines(state)).toEqual({ start: 1, end: 1 });
	});

	it("gives null for a cursor alone", () => {
		const state = EditorState.create({ doc: DOC, selection: { anchor: 2 } });

		expect(readSelectedLines(state)).toBeNull();
	});
});
