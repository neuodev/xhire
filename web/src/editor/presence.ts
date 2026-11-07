import {
	ChangeSet,
	type EditorState,
	type Extension,
	StateEffect,
	StateField,
	type Text,
	type TransactionSpec,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import type { Highlight } from "@xhire/common";

/**
 * The interviewer's cursor in the technical interview's code: the lines it highlights selected, and
 * its name just after the first. All of it moves with the code as the candidate types, and all of
 * it, name included, clears once they edit the lines it selects.
 */

/** The page sent the agent the code as it is now, so the agent's line numbers count from here. */
export const snapshotted = StateEffect.define<void>();

/** The interviewer's new highlight, which replaces the last. */
const highlighted = StateEffect.define<DecorationSet>();

/** The code `doc` as the agent last got it, and the edits made since: none yet. */
function buildSnapshot(doc: Text): { doc: Text; changes: ChangeSet } {
	return { doc, changes: ChangeSet.empty(doc.length) };
}

/** The code the agent last got, and the edits made since. */
const sent = StateField.define<{ doc: Text; changes: ChangeSet }>({
	create: (state) => buildSnapshot(state.doc),
	update(snapshot, transaction) {
		if (transaction.effects.some((effect) => effect.is(snapshotted)))
			return buildSnapshot(transaction.newDoc);
		if (!transaction.docChanged) return snapshot;
		return { doc: snapshot.doc, changes: snapshot.changes.compose(transaction.changes) };
	},
});

/** The interviewer's name, drawn in the line. */
class Name extends WidgetType {
	constructor(
		/** The text it shows. */
		private readonly text: string,
	) {
		super();
	}

	/** Its element, which mirror.ts styles. */
	toDOM(): HTMLElement {
		const element = document.createElement("span");
		element.className = "cm-interviewer-name";
		element.textContent = this.text;
		return element;
	}
}

/**
 * The cursor on the lines from `from` to `to`. The selection starts at the lines' smallest indent,
 * so it reads as one shape, and skips blank lines; only blank lines draw nothing.
 *
 *   "    if a:\n      b" → selected from column 4 on both lines
 */
function buildCursor(doc: Text, range: { from: number; to: number }, name: string): DecorationSet {
	const first = doc.lineAt(range.from).number;
	const count = doc.lineAt(range.to).number - first + 1;
	/** The lines that hold code: a blank one takes no selection. */
	const lines = Array.from({ length: count }, (_, index) => doc.line(first + index)).filter(
		(line) => line.text.trim() !== "",
	);
	const head = lines.at(0);
	if (head === undefined) return Decoration.none;
	const indent = Math.min(...lines.map((line) => line.text.search(/\S/)));
	/** Each line's selection, rounded where the shape starts and ends. */
	const selected = lines.map((line, index) => {
		const classes = [
			"cm-interviewer-selected",
			index === 0 && "cm-interviewer-first",
			index === lines.length - 1 && "cm-interviewer-last",
		];
		const mark = Decoration.mark({ class: classes.filter(Boolean).join(" ") });
		return mark.range(line.from + indent, line.to);
	});
	return Decoration.set(
		[...selected, Decoration.widget({ widget: new Name(name), side: 1 }).range(head.to)],
		true,
	);
}

/**
 * What draws the interviewer's highlight. Its line numbers count in the code the agent last got, so
 * they are moved by the edits made since; nothing is drawn for lines that code does not have.
 *
 *   line 11, one line typed above it since the snapshot → drawn on line 12
 *
 * The code scrolls to it, unless the candidate is typing.
 */
export function buildHighlightSpec(
	state: EditorState,
	lines: Highlight,
	name: string,
): TransactionSpec {
	const snapshot = state.field(sent);
	if (lines.end > snapshot.doc.lines) return {};
	const from = snapshot.changes.mapPos(snapshot.doc.line(lines.start).from, 1);
	const to = snapshot.changes.mapPos(snapshot.doc.line(lines.end).to, -1);
	const drawn = highlighted.of(buildCursor(state.doc, { from, to }, name));
	if (!snapshot.changes.empty) return { effects: drawn };
	return { effects: [drawn, EditorView.scrollIntoView(from, { y: "nearest" })] };
}

/** Whether `changes` edit the selected code; the name, which takes no room, never counts. */
function isSelectionEdited(cursor: DecorationSet, changes: ChangeSet): boolean {
	let edited = false;
	cursor.between(0, changes.length, (from, to) => {
		if (from < to && changes.touchesRange(from, to)) edited = true;
	});
	return edited;
}

/**
 * The cursor drawn, wrapped around code's colours so they never split its selection. It moves with
 * the code, and goes whole, its name too, once the candidate edits the code it selects: a name with
 * nothing selected beside it would point at nothing.
 *   typed above the lines         → moved down with them
 *   typed inside the lines        → gone: no selection, no name
 */
const cursor = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(drawn, transaction) {
		const next = transaction.effects.find((effect) => effect.is(highlighted));
		if (next !== undefined) return next.value;
		if (!transaction.docChanged) return drawn;
		if (isSelectionEdited(drawn, transaction.changes)) return Decoration.none;
		return drawn.map(transaction.changes);
	},
	provide: (field) => EditorView.outerDecorations.from(field),
});

/** What the interviewer's cursor needs in the editor; its look is in mirror.ts. */
export const PRESENCE: Extension = [sent, cursor];
