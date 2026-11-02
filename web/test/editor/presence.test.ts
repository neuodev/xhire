// @vitest-environment jsdom
import { EditorState } from "@codemirror/state";
import { type Decoration, EditorView, type WidgetType } from "@codemirror/view";
import { describe, expect, it } from "vitest";

import { highlighting, PRESENCE, snapshotted } from "@/editor/presence";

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

/** An editor holding `doc`, as the agent last got it. */
function editing(doc = CODE): EditorState {
	return EditorState.create({ doc, extensions: PRESENCE });
}

/** The state with lines from `start` to `end` highlighted. */
function highlight(state: EditorState, start: number, end: number): EditorState {
	return state.update(highlighting(state, { start, end }, "Xhire")).state;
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

/** The caret's and name's elements, in order. */
function parts(state: EditorState): HTMLElement[] {
	return pieces(state)
		.map((piece): WidgetType | undefined => piece.value.spec.widget)
		.flatMap((widget) => (widget === undefined ? [] : [widget.toDOM(new EditorView())]));
}

describe("highlighting", () => {
	it("selects the lines from their smallest indent, with the caret and name on the first", () => {
		const state = highlight(editing(), 7, 8);
		const line = state.doc.line(7);

		expect(selected(state)).toEqual(["if need in seen:", "  return [seen[need], i]"]);
		expect(pieces(state).at(0)?.from).toBe(line.from + 4);
		expect(pieces(state).at(2)?.from).toBe(line.to);
		expect(parts(state).map((part) => part.textContent)).toEqual(["", "Xhire"]);
		expect(parts(state).map((part) => part.className)).toEqual([
			"cm-interviewer-caret",
			"cm-interviewer-name",
		]);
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

	it("moves the numbers by what was typed since the snapshot", () => {
		const state = highlight(typedAt(editing(), 2, "  # each number\n"), 7, 8);
		expect(selected(state)).toEqual(["if need in seen:", "  return [seen[need], i]"]);
		expect(state.doc.lineAt(pieces(state).at(0)?.from ?? 0).number).toBe(8);
	});

	it("counts from the latest snapshot", () => {
		const typed = typedAt(editing(), 2, "  # each number\n");
		const sent = typed.update({ effects: snapshotted.of() }).state;
		expect(selected(highlight(sent, 8, 8))).toEqual(["if need in seen:"]);
	});

	it("draws nothing when every line was deleted since the snapshot", () => {
		const state = editing();
		const line = state.doc.line(7);
		const cleared = state.update({
			changes: { from: line.from, to: state.doc.line(8).to, insert: "\n" },
		}).state;
		expect(selected(highlight(cleared, 7, 8))).toEqual([]);
	});

	it("scrolls to the lines, unless the candidate is typing", () => {
		const effects = (state: EditorState) =>
			state.update(highlighting(state, { start: 7, end: 8 }, "Xhire")).effects.length;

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

	it("clears all of the selection, and keeps the caret, when the candidate edits part of it", () => {
		const state = highlight(editing(), 7, 8);
		const edited = state.update({ changes: { from: state.doc.line(8).to, insert: "x" } }).state;
		expect(selected(edited)).toEqual([]);
		expect(parts(edited).map((part) => part.className)).toEqual([
			"cm-interviewer-caret",
			"cm-interviewer-name",
		]);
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
