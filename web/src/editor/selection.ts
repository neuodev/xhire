import type { EditorState } from "@codemirror/state";
import type { LineRange } from "@xhire/common";

/**
 * The lines the candidate selected in an editor, counted from 1, as the agent is told them; null
 * when nothing is selected, a cursor alone:
 *   from line 42 to line 44 selected → { start: 42, end: 44 }
 *   part of line 7 selected          → { start: 7, end: 7 }
 *   the cursor on line 3             → null
 */
export function readSelectedLines(state: EditorState): LineRange | null {
	const selected = state.selection.main;
	if (selected.empty) return null;
	return {
		start: state.doc.lineAt(selected.from).number,
		end: state.doc.lineAt(selected.to).number,
	};
}
