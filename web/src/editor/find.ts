import { getSearchQuery, SearchQuery, setSearchQuery } from "@codemirror/search";
import type { EditorState, TransactionSpec } from "@codemirror/state";

/**
 * Find in a repository's file, as Zed finds (components/call/repository/find.tsx): the query is
 * CodeMirror's own (getSearchQuery), changed a field at a time, and each change selects the first
 * match from the caret, so the file follows the typing; the bar counts the matches, and says which
 * one is selected.
 */

/** The options the bar toggles, and what is typed. */
export type QueryChange = Partial<{
	search: string;
	caseSensitive: boolean;
	wholeWord: boolean;
	regexp: boolean;
}>;

/** The most matches counted, so a search for "e" in a large file keeps up with the typing. */
export const MATCH_LIMIT = 999;

/**
 * The transaction that changes the file's query by `change`, and selects the first match at or
 * after the caret, scrolled into view; the selection stays where it is with no match, or with an
 * invalid regular expression:
 *   "lim" typed, "limit" on line 4 and 9, the caret on line 6 → "limit" on line 9 selected
 *   "lim" typed, the caret past the last match                → the selection stays
 */
export function changeQuery(state: EditorState, change: QueryChange): TransactionSpec {
	const now = getSearchQuery(state);
	const query = new SearchQuery({
		search: now.search,
		caseSensitive: now.caseSensitive,
		wholeWord: now.wholeWord,
		regexp: now.regexp,
		...change,
	});
	const effects = setSearchQuery.of(query);
	if (!query.valid) return { effects };
	const first = query.getCursor(state, state.selection.main.from).next();
	if (first.done) return { effects };
	return {
		effects,
		selection: { anchor: first.value.from, head: first.value.to },
		scrollIntoView: true,
	};
}

/**
 * How many matches the file's query has, up to MATCH_LIMIT, and which is selected, counted from 1;
 * null when none is:
 *   "limit" 3 times, the second selected → { total: 3, current: 2, capped: false }
 *   "e" 4,000 times, none selected       → { total: 999, current: null, capped: true }
 *   an empty or invalid query            → { total: 0, current: null, capped: false }
 */
export function countMatches(state: EditorState): MatchCount {
	const query = getSearchQuery(state);
	if (!query.valid) return { total: 0, current: null, capped: false };
	const selected = state.selection.main;
	const cursor = query.getCursor(state);
	let total = 0;
	let current: number | null = null;
	for (let match = cursor.next(); !match.done; match = cursor.next()) {
		if (total === MATCH_LIMIT) return { total, current, capped: true };
		total += 1;
		if (match.value.from === selected.from && match.value.to === selected.to) current = total;
	}
	return { total, current, capped: false };
}

/** A query's matches, as countMatches counts them. */
export type MatchCount = {
	/** How many, up to MATCH_LIMIT. */
	total: number;
	/** The selected one, counted from 1; null when none is. */
	current: number | null;
	/** Whether there are more than MATCH_LIMIT, so `total` is only the first of them. */
	capped: boolean;
};
