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
 * The interviewer's cursor in the technical interview's code: a caret at the start of the lines it
 * highlights, those lines selected, and its name just after the first. All of it moves with the
 * code as the candidate types, and the selection clears once they edit it.
 */

/** The page sent the agent the code as it is now, so the agent's line numbers count from here. */
export const snapshotted = StateEffect.define<void>();

/** The interviewer's new highlight, which replaces the last. */
const highlighted = StateEffect.define<DecorationSet>();

/** The code `doc` as the agent last got it, and the edits made since: none yet. */
function sinceSnapshot(doc: Text): { doc: Text; changes: ChangeSet } {
	return { doc, changes: ChangeSet.empty(doc.length) };
}

/** The code the agent last got, and the edits made since. */
const sent = StateField.define<{ doc: Text; changes: ChangeSet }>({
	create: (state) => sinceSnapshot(state.doc),
	update(snapshot, transaction) {
		if (transaction.effects.some((effect) => effect.is(snapshotted)))
			return sinceSnapshot(transaction.newDoc);
		if (!transaction.docChanged) return snapshot;
		return { doc: snapshot.doc, changes: snapshot.changes.compose(transaction.changes) };
	},
});

/** A piece of the cursor drawn in the line: its caret or its name. */
class Part extends WidgetType {
	constructor(
		/** Its class, which mirror.ts styles. */
		private readonly className: string,
		/** The text it shows. */
		private readonly text: string,
	) {
		super();
	}

	/** Its element. */
	toDOM(): HTMLElement {
		const element = document.createElement("span");
		element.className = this.className;
		element.textContent = this.text;
		return element;
	}
}

/**
 * The cursor on the lines from `from` to `to`. The selection starts at the lines' smallest indent,
 * so it reads as one shape, and skips blank lines; only blank lines draw nothing.
 *
 *   "    if a:\n      b" → selected from column 4 on both lines, the caret at the first's column 4
 */
function cursorOn(doc: Text, range: { from: number; to: number }, name: string): DecorationSet {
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
		[
			Decoration.widget({ widget: new Part("cm-interviewer-caret", ""), side: -1 }).range(
				head.from + indent,
			),
			...selected,
			Decoration.widget({ widget: new Part("cm-interviewer-name", name), side: 1 }).range(head.to),
		],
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
export function highlighting(state: EditorState, lines: Highlight, name: string): TransactionSpec {
	const snapshot = state.field(sent);
	if (lines.end > snapshot.doc.lines) return {};
	const from = snapshot.changes.mapPos(snapshot.doc.line(lines.start).from, 1);
	const to = snapshot.changes.mapPos(snapshot.doc.line(lines.end).to, -1);
	const drawn = highlighted.of(cursorOn(state.doc, { from, to }, name));
	if (!snapshot.changes.empty) return { effects: drawn };
	return { effects: [drawn, EditorView.scrollIntoView(from, { y: "nearest" })] };
}

/** Whether `changes` edit the selected code; the caret and name, which take no room, never count. */
function editsSelection(cursor: DecorationSet, changes: ChangeSet): boolean {
	let edited = false;
	cursor.between(0, changes.length, (from, to) => {
		if (from < to && changes.touchesRange(from, to)) edited = true;
	});
	return edited;
}

/** The cursor drawn, wrapped around code's colours so they never split its selection. */
const cursor = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(drawn, transaction) {
		const next = transaction.effects.find((effect) => effect.is(highlighted));
		if (next !== undefined) return next.value;
		if (!transaction.docChanged) return drawn;
		const mapped = drawn.map(transaction.changes);
		if (!editsSelection(drawn, transaction.changes)) return mapped;
		return mapped.update({ filter: (from, to) => from === to });
	},
	provide: (field) => EditorView.outerDecorations.from(field),
});

/** What the interviewer's cursor needs in the editor; its look is in mirror.ts. */
export const PRESENCE: Extension = [sent, cursor];
