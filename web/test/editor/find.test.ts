import { search } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { changeQuery, countMatches, MATCH_LIMIT, type QueryChange } from "@/editor/find";

/** A file holding `doc`, its caret at `caret`, with find on. */
function opening(doc: string, caret = 0): EditorState {
	return EditorState.create({ doc, selection: { anchor: caret }, extensions: search() });
}

/** The state after `change`. */
function changing(state: EditorState, change: QueryChange): EditorState {
	return state.update(changeQuery(state, change)).state;
}

/** The selected text. */
function readSelected(state: EditorState): string {
	return state.sliceDoc(state.selection.main.from, state.selection.main.to);
}

const FILE = "limit = 1\nLimit = 2\nunlimited = 3\nlimit = 4";

describe("changeQuery", () => {
	it("selects the first match from the caret as the query is typed", () => {
		const typed = changing(opening(FILE, FILE.indexOf("Limit")), { search: "limit" });

		expect(readSelected(typed)).toBe("Limit");
		expect(typed.selection.main.from).toBe(FILE.indexOf("Limit"));
	});

	it("keeps the other options as one changes", () => {
		const exact = changing(changing(opening(FILE, 1), { search: "limit" }), {
			caseSensitive: true,
		});

		expect(readSelected(exact)).toBe("limit");
		expect(exact.selection.main.from).toBe(FILE.indexOf("unlimited") + 2);
	});

	it("leaves the selection with no match after the caret, or a query that does not parse", () => {
		const after = changing(opening(FILE, FILE.length), { search: "limit" });
		const broken = changing(opening(FILE), { search: "(", regexp: true });

		expect(after.selection.main.empty).toBe(true);
		expect(broken.selection.main.empty).toBe(true);
	});
});

describe("countMatches", () => {
	it("counts the matches, and which is selected", () => {
		const found = changing(opening(FILE), { search: "limit", wholeWord: true });

		expect(countMatches(found)).toEqual({ total: 3, current: 1, capped: false });
	});

	it("counts with none selected once the selection moves off them", () => {
		const found = changing(opening(FILE), { search: "limit" });
		const moved = found.update({ selection: { anchor: 0 } }).state;

		expect(countMatches(moved)).toEqual({ total: 4, current: null, capped: false });
	});

	it("counts nothing for an empty query", () => {
		expect(countMatches(opening(FILE))).toEqual({ total: 0, current: null, capped: false });
	});

	it("stops at the limit", () => {
		const many = changing(opening("e".repeat(MATCH_LIMIT + 1)), { search: "e" });

		expect(countMatches(many)).toEqual({ total: MATCH_LIMIT, current: 1, capped: true });
	});
});
