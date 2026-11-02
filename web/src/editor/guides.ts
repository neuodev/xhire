import { countColumn, type EditorState, type Extension, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";

/** The vertical lines marking each level of indented code in the code editor (editor/mirror.ts). */

/** CodeMirror's padding before a line's text, in px, which a guide's position starts after. */
const LINE_PADDING_PX = 6;

/** A guide's colour: the line numbers' at half strength, as a hairline is too faint beside code. */
const COLOR = "color-mix(in srgb, var(--faint) 50%, transparent)";

/**
 * The columns each line draws a guide at: one under the first character of every line it is nested
 * in, however far each is indented. A blank line takes the guides of the next line with text.
 *   "a:", "  b:", "    c", "", "  d" → [], [0], [0, 2], [0], [0]
 */
export function guidesOf(lines: readonly string[], tabSize: number): number[][] {
	let enclosing: number[] = [];
	const guides = lines.map((line) => {
		if (line.trim() === "") return null;
		const indent = countColumn(line, tabSize, line.search(/\S/));
		const own = enclosing.filter((column) => column < indent);
		enclosing = [...own, indent];
		return own;
	});
	return guides.map(
		(own, index) => own ?? guides.slice(index + 1).find((later) => later !== null) ?? [],
	);
}

/**
 * A guide's width in CSS px, a whole number of screen pixels at the display's `scale`, so no guide
 * rounds wider than another: 1px at 1.4 × scale is 1.4 screen pixels, drawn as 1 or 2.
 *   1 → 1px;  1.4 → 1 / 1.4 = 0.71px (1 pixel);  2 → 2 / 2 = 1px (2 pixels)
 */
export function widthOf(scale: number): number {
	return Math.max(1, Math.round(scale)) / scale;
}

/** A line's guides: [0, 4] → one layer at 6px, one at 6px + 4ch. */
function backgroundOf(columns: readonly number[]): string {
	const width = widthOf(devicePixelRatio);
	return columns
		.map(
			(column) =>
				`linear-gradient(${COLOR}, ${COLOR}) calc(${LINE_PADDING_PX}px + ${column}ch) 0 / ${width}px 100% no-repeat`,
		)
		.join(", ");
}

/** The state's guides, on the lines that have any. */
function decorationsOf(state: EditorState): DecorationSet {
	const lines = state.doc.toString().split("\n");
	const ranges = guidesOf(lines, state.tabSize).flatMap((columns, index) => {
		if (columns.length === 0) return [];
		const attributes = { style: `background: ${backgroundOf(columns)}` };
		return [Decoration.line({ attributes }).range(state.doc.line(index + 1).from)];
	});
	return Decoration.set(ranges);
}

/** Vertical lines marking each level of the code, redrawn as it changes. */
export const INDENT_GUIDES: Extension = StateField.define<DecorationSet>({
	create: decorationsOf,
	update: (guides, transaction) =>
		transaction.docChanged ? decorationsOf(transaction.state) : guides,
	provide: (field) => EditorView.decorations.from(field),
});
