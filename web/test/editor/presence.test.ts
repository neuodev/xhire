// @vitest-environment jsdom
import { EditorState } from "@codemirror/state";
import { type Decoration, EditorView, type WidgetType } from "@codemirror/view";
import { describe, expect, it } from "vitest";

import {
	buildCodeHighlightSpec,
	buildHighlightSpec,
	KEPT_VERSIONS,
	PRESENCE,
	streamed,
} from "@/editor/presence";

/** The version the agent got the code at, which highlights name. */
const VERSION = 1_000;

/** The code these tests start from: lines 7 and 8 are the ones highlighted. */
const CODE = [
	"def two_sum(nums, target):",
	"  seen = {}",
	"",
	"  for i, num in enumerate(nums):",
	"    need = target - num",
	"",
	"    if need in seen:",
	"      return [seen[need], i]",
	"",
	"    seen[num] = i",
	"",
	"  return []",
].join("\n");

/** One piece of the cursor, by where it is. */
type Piece = { from: number; to: number; value: Decoration };

/** An editor holding `doc`, as the agent got it at VERSION. */
function editing(doc = CODE): EditorState {
	return sentAt(EditorState.create({ doc, extensions: PRESENCE }), VERSION);
}

/** The state, as streamed to the agent at `version`. */
function sentAt(state: EditorState, version: number): EditorState {
	return state.update({ effects: streamed.of(version) }).state;
}

/** The state with lines from `start` to `end` of `version` highlighted. */
function highlight(state: EditorState, start: number, end: number, version = VERSION): EditorState {
	return state.update(buildCodeHighlightSpec(state, { start, end, version }, "Xhire")).state;
}

/** The state with `insert` typed at the start of line `number`. */
function typedAt(state: EditorState, number: number, insert: string): EditorState {
	return state.update({ changes: { from: state.doc.line(number).from, insert } }).state;
}

/** The pieces drawn in the state, in order. */
function pieces(state: EditorState): Piece[] {
	const [source] = state.facet(EditorView.outerDecorations);
	if (source === undefined || typeof source === "function") throw new Error("expected a cursor");
	const found: Piece[] = [];
	source.between(0, state.doc.length, (from, to, value) => {
		found.push({ from, to, value });
	});
	return found;
}

/** The text of each selected line, in order. */
function selected(state: EditorState): string[] {
	return pieces(state)
		.filter((piece) => piece.from < piece.to)
		.map((piece) => state.sliceDoc(piece.from, piece.to));
}

/** The name's element, when drawn. */
function names(state: EditorState): HTMLElement[] {
	return pieces(state)
		.map((piece): WidgetType | undefined => piece.value.spec.widget)
		.flatMap((widget) => (widget === undefined ? [] : [widget.toDOM(new EditorView())]));
}

describe("buildHighlightSpec", () => {
	/** A file that never changes, with no version streamed. */
	const file = () => EditorState.create({ doc: CODE, extensions: PRESENCE });

	/** The file with lines from `start` to `end` highlighted. */
	const highlightFile = (start: number, end: number) => {
		const state = file();
		return state.update(buildHighlightSpec(state, { start, end }, "Xhire"));
	};

	it("selects the lines as the file has them, and scrolls to them", () => {
		const transaction = highlightFile(7, 8);
		expect(selected(transaction.state)).toEqual(["if need in seen:", "  return [seen[need], i]"]);
		expect(transaction.effects).toHaveLength(2);
	});

	it("draws nothing for lines the file does not have", () => {
		expect(pieces(highlightFile(12, 13).state)).toEqual([]);
	});
});

describe("buildCodeHighlightSpec", () => {
	it("selects the lines from their smallest indent, with the name on the first", () => {
		const state = highlight(editing(), 7, 8);
		const line = state.doc.line(7);

		expect(selected(state)).toEqual(["if need in seen:", "  return [seen[need], i]"]);
		expect(pieces(state).at(0)?.from).toBe(line.from + 4);
		expect(pieces(state).at(1)?.from).toBe(line.to);
		expect(names(state).map((name) => name.textContent)).toEqual(["Xhire"]);
		expect(names(state).map((name) => name.className)).toEqual(["cm-interviewer-name"]);
	});

	it("rounds the shape at its first and last lines, a single line at both", () => {
		const classes = (state: EditorState) =>
			pieces(state)
				.filter((piece) => piece.from < piece.to)
				.map((piece) => piece.value.spec.class);

		expect(classes(highlight(editing(), 7, 8))).toEqual([
			"cm-interviewer-selected cm-interviewer-first",
			"cm-interviewer-selected cm-interviewer-last",
		]);
		expect(classes(highlight(editing(), 12, 12))).toEqual([
			"cm-interviewer-selected cm-interviewer-first cm-interviewer-last",
		]);
	});

	it("works on the first line", () => {
		expect(selected(highlight(editing(), 1, 1))).toEqual(["def two_sum(nums, target):"]);
	});

	it("skips blank lines inside the range, and draws nothing for only blank ones", () => {
		expect(selected(highlight(editing(), 8, 10))).toEqual([
			"  return [seen[need], i]",
			"seen[num] = i",
		]);
		expect(pieces(highlight(editing(), 6, 6))).toEqual([]);
	});

	it("replaces the last highlight", () => {
		const state = highlight(highlight(editing(), 7, 8), 12, 12);
		expect(selected(state)).toEqual(["return []"]);
	});

	it.each([
		["run backwards", 8, 7],
		["pass the last line", 12, 13],
	])("draws nothing for lines that %s", (_, start, end) => {
		expect(pieces(highlight(editing(), start, end))).toEqual([]);
	});

	it("moves the numbers by what was typed since the version", () => {
		const state = highlight(typedAt(editing(), 2, "  # each number\n"), 7, 8);
		expect(selected(state)).toEqual(["if need in seen:", "  return [seen[need], i]"]);
		expect(state.doc.lineAt(pieces(state).at(0)?.from ?? 0).number).toBe(8);
	});

	it("counts in the version the highlight names, older or newer", () => {
		const later = sentAt(typedAt(editing(), 2, "  # each number\n"), VERSION + 1);
		const typed = typedAt(later, 1, "# two sum\n");

		expect(selected(highlight(typed, 7, 7))).toEqual(["if need in seen:"]);
		expect(selected(highlight(typed, 8, 8, VERSION + 1))).toEqual(["if need in seen:"]);
	});

	it("draws nothing for a version it never kept, or no longer keeps", () => {
		expect(pieces(highlight(editing(), 7, 8, VERSION + 1))).toEqual([]);

		const sent = Array.from({ length: KEPT_VERSIONS }, (_, index) => VERSION + index + 1);
		const crowded = sent.reduce(sentAt, editing());
		expect(pieces(highlight(crowded, 7, 8))).toEqual([]);
		expect(selected(highlight(crowded, 7, 7, VERSION + 1))).toEqual(["if need in seen:"]);
	});

	it("draws nothing when every line was deleted since the version", () => {
		const state = editing();
		const line = state.doc.line(7);
		const cleared = state.update({
			changes: { from: line.from, to: state.doc.line(8).to, insert: "\n" },
		}).state;
		expect(selected(highlight(cleared, 7, 8))).toEqual([]);
	});

	it("scrolls to the lines, unless the candidate is typing", () => {
		const effects = (state: EditorState) =>
			state.update(buildCodeHighlightSpec(state, { start: 7, end: 8, version: VERSION }, "Xhire"))
				.effects.length;

		expect(effects(editing())).toBe(2);
		expect(effects(typedAt(editing(), 2, "x"))).toBe(1);
	});
});

describe("the cursor as the code changes", () => {
	it("moves with the code when the candidate types above it", () => {
		const state = typedAt(highlight(editing(), 7, 8), 2, "  # each number\n");
		expect(selected(state)).toEqual(["if need in seen:", "  return [seen[need], i]"]);
		expect(state.doc.lineAt(pieces(state).at(0)?.from ?? 0).number).toBe(8);
	});

	it("clears all of the selection, and the name with it, when the candidate edits part of it", () => {
		const state = highlight(editing(), 7, 8);
		const edited = state.update({ changes: { from: state.doc.line(8).to, insert: "x" } }).state;
		expect(selected(edited)).toEqual([]);
		expect(names(edited)).toEqual([]);
	});

	it("keeps the selection when the candidate edits only the indent before it", () => {
		const state = typedAt(highlight(editing(), 7, 8), 7, " ");
		expect(selected(state)).toEqual(["if need in seen:", "  return [seen[need], i]"]);
	});

	it("stays when something else changes", () => {
		const state = highlight(editing(), 7, 8);
		expect(selected(state.update({ selection: { anchor: 0 } }).state)).toEqual(selected(state));
	});
});
