import {
	ChangeSet,
	type EditorState,
	type Extension,
	StateEffect,
	StateField,
	type Text,
	type Transaction,
	type TransactionSpec,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import type { CodeHighlight, CodeVersion, Highlight } from "@xhire/common";

/**
 * The interviewer's cursor in the technical interview's code: the lines it highlights selected, and
 * its name just after the first. All of it moves with the code as the candidate types, and all of
 * it, name included, clears once they edit the lines it selects.
 */

/**
 * How many of the versions streamed to the agent are kept to move its highlights from. Its lines
 * count in the code the model was given before its reply, a few seconds back: at one version every
 * 300 ms of typing (stream.ts), 100 cover 100 × 300 ms = 30 s.
 */
export const KEPT_VERSIONS = 100;

/** The page streamed the agent the code as it is now, at this version (stream.ts). */
export const streamed = StateEffect.define<CodeVersion>();

/** The interviewer's new highlight, which replaces the last. */
const highlighted = StateEffect.define<DecorationSet>();

/** A version of the code the agent got, and the edits made since. */
type Sent = { version: CodeVersion; doc: Text; changes: ChangeSet };

/**
 * The versions the agent got, the latest KEPT_VERSIONS, each with the edits made since, so a
 * highlight in any of them moves to the code as it is now:
 *
 *   version 30 sent, then a line typed at the top → version 30's changes move its lines one down
 */
const sent = StateField.define<readonly Sent[]>({
	create: () => [],
	update: (kept, transaction) =>
		[...moveSent(kept, transaction), ...readStreamed(transaction)].slice(-KEPT_VERSIONS),
});

/** Each version kept, with the transaction's edits added to those made since it. */
function moveSent(kept: readonly Sent[], transaction: Transaction): readonly Sent[] {
	if (!transaction.docChanged) return kept;
	return kept.map((version) => ({
		...version,
		changes: version.changes.compose(transaction.changes),
	}));
}

/** The versions the transaction marks as sent, with no edits since yet. */
function readStreamed(transaction: Transaction): Sent[] {
	return transaction.effects
		.filter((effect) => effect.is(streamed))
		.map((effect) => ({
			version: effect.value,
			doc: transaction.newDoc,
			changes: ChangeSet.empty(transaction.newDoc.length),
		}));
}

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
 * What draws the interviewer's highlight of lines of a file that never changes, as the assessment
 * review's viewer shows; nothing for lines it does not have. The file scrolls to it.
 *
 *   lines 7 to 8 of a 12-line file → drawn on lines 7 to 8
 *   lines 12 to 13                 → nothing
 */
export function buildHighlightSpec(
	state: EditorState,
	lines: Highlight,
	name: string,
): TransactionSpec {
	if (lines.end > state.doc.lines) return {};
	const from = state.doc.line(lines.start).from;
	const drawn = highlighted.of(
		buildCursor(state.doc, { from, to: state.doc.line(lines.end).to }, name),
	);
	return { effects: [drawn, EditorView.scrollIntoView(from, { y: "nearest" })] };
}

/**
 * What draws the interviewer's highlight of the candidate's code. Its line numbers count in the
 * version of the code it names, so they are moved by the edits made since; nothing is drawn for a
 * version not kept (one of another language's editor, or too old), or lines that version does not
 * have.
 *
 *   line 11 of version 30, one line typed above it since → drawn on line 12
 *   version 7, long gone                                → nothing
 *
 * The code scrolls to it, unless the candidate typed since.
 */
export function buildCodeHighlightSpec(
	state: EditorState,
	lines: CodeHighlight,
	name: string,
): TransactionSpec {
	const basis = state.field(sent).find((kept) => kept.version === lines.version);
	if (basis === undefined || lines.end > basis.doc.lines) return {};
	const from = basis.changes.mapPos(basis.doc.line(lines.start).from, 1);
	const to = basis.changes.mapPos(basis.doc.line(lines.end).to, -1);
	const drawn = highlighted.of(buildCursor(state.doc, { from, to }, name));
	if (!basis.changes.empty) return { effects: drawn };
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
