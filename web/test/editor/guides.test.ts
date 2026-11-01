import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { describe, expect, it, vi } from "vitest";

import { guidesOf, INDENT_GUIDES, widthOf } from "@/editor/guides";

/** Spaces a tab counts for in these tests. */
const TAB_SIZE = 4;

/** How many lines of the state draw guides. */
function guidedLines(state: EditorState): number {
	const [guides] = state.facet(EditorView.decorations);
	if (guides === undefined || typeof guides === "function") throw new Error("expected guides");
	return guides.size;
}

describe("guidesOf", () => {
	it("draws a guide under each line a line is nested in, at any indent", () => {
		const lines = [
			"class Solution:",
			"    def twoSum(self):",
			"      hash_map = {}",
			"      for i in nums:",
			"        hash_map[i] = i",
			"      return []",
		];

		expect(guidesOf(lines, TAB_SIZE)).toEqual([[], [0], [0, 4], [0, 4], [0, 4, 6], [0, 4]]);
	});

	it("ends a guide where its block ends", () => {
		expect(guidesOf(["a {", "  b", "}", "c"], TAB_SIZE)).toEqual([[], [0], [], []]);
	});

	it("carries the next line's guides across a blank line, and none past the last", () => {
		expect(guidesOf(["a:", "  b:", "", "    c", "", "  d", ""], TAB_SIZE)).toEqual([
			[],
			[0],
			[0, 2],
			[0, 2],
			[0],
			[0],
			[],
		]);
	});

	it("counts a tab as its size", () => {
		expect(guidesOf(["a", "\tb", "\t\tc"], TAB_SIZE)).toEqual([[], [0], [0, 4]]);
	});
});

describe("widthOf", () => {
	it("is a whole number of screen pixels at any display scale, and never none", () => {
		expect(widthOf(1)).toBe(1);
		expect(widthOf(1.4) * 1.4).toBeCloseTo(1);
		expect(widthOf(2)).toBe(1);
		expect(widthOf(2.5) * 2.5).toBeCloseTo(3);
		expect(widthOf(0.3) * 0.3).toBeCloseTo(1);
	});
});

describe("INDENT_GUIDES", () => {
	it("follows the code as it changes, and keeps them when only the caret moves", () => {
		vi.stubGlobal("devicePixelRatio", 1);
		const state = EditorState.create({ doc: "a:\n    b", extensions: INDENT_GUIDES });

		const moved = state.update({ selection: EditorSelection.single(1) }).state;
		const changed = moved.update({ changes: { from: moved.doc.length, insert: "\n    c" } }).state;

		expect(guidedLines(moved)).toBe(1);
		expect(guidedLines(changed)).toBe(2);
	});
});
