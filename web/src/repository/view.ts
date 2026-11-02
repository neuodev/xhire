import type { EditorState } from "@codemirror/state";
import type { RepositoryView } from "@xhire/common";

/**
 * What the candidate is looking at in a file, as the agent is told it (EDITOR_TOPIC): line numbers
 * alone, never the code:
 *
 *   lines 30 to 58 drawn, nothing selected → { path, view: { start: 30, end: 58 }, selection: null }
 *   from line 42 to 44 selected            → { …, selection: { start: 42, end: 44 } }
 */
export function readRepositoryView({
	path,
	state,
	viewport,
}: {
	path: string;
	state: EditorState;
	viewport: { from: number; to: number };
}): RepositoryView {
	const selected = state.selection.main;
	return {
		path,
		view: {
			start: state.doc.lineAt(viewport.from).number,
			end: state.doc.lineAt(viewport.to).number,
		},
		selection: selected.empty
			? null
			: {
					start: state.doc.lineAt(selected.from).number,
					end: state.doc.lineAt(selected.to).number,
				},
	};
}
