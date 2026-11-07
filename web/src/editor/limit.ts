import { EditorState, type Extension } from "@codemirror/state";

/**
 * Keeps an editor's code within `max` characters: an edit that would take the code past it is
 * refused whole, and `onRefused` hears of it, so the page can say why nothing happened. An edit
 * that shortens code already past it, as code saved under a larger limit, is let through.
 *
 *   max 10, "12345678" + "ab"      → "12345678ab": 10 is within
 *   max 10, "12345678" + "abc"     → refused: 11 would pass it
 *   max 10, 12 characters, one cut → 11, let through: it shortens
 */
export function limitLength(max: number, onRefused: () => void): Extension {
	return EditorState.transactionFilter.of((transaction) => {
		const length = transaction.newDoc.length;
		const grows = length > transaction.startState.doc.length;
		if (!transaction.docChanged || length <= max || !grows) return transaction;
		onRefused();
		return [];
	});
}
