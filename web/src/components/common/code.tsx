import { cva } from "class-variance-authority";
import type { ThemedToken } from "shiki/core";

import { CopyCode } from "@/components/common/copy";
import type { Language } from "@/editor/code";
import { piecesOf, type Shift } from "@/editor/shifted";

/**
 * A code block as we show it read-only, the same everywhere: in a reply, a document, a published
 * post, and around the editor's own code (editor/block.tsx), which shares its frame. Pure
 * markup, so a server page can render it too.
 */

/**
 * A code block as Linear's product draws one: white on a 0.5px hairline, 8px corners, Geist Mono at
 * 14px on 20px lines. Code reads left to right in either language; a long line scrolls inside the
 * block, whose corners clip the scrollbar. `bare` is for code that fills a card, which frames it.
 */
export const codeFrame = cva("group/code relative overflow-hidden text-start", {
	variants: {
		bare: {
			false: "rounded-[8px] border-[0.5px] border-hairline bg-canvas-elevated",
			true: "bg-card",
		},
	},
	defaultVariants: { bare: false },
});

/**
 * The language and copy button, floating over the block's top end without a frame of their own:
 * the block's fill only hides the code scrolling under them. Shown while the block is hovered,
 * edited (`data-editing` on the frame) or its menu is open; always on a touch screen, which
 * cannot hover.
 */
export const CODE_CORNER =
	"absolute end-1.5 top-1.5 flex items-center rounded-pill bg-inherit font-sans text-body-sm text-mute opacity-0 transition-opacity focus-within:opacity-100 group-hover/code:opacity-100 group-data-[editing=true]/code:opacity-100 has-data-popup-open:opacity-100 [@media(hover:none)]:opacity-100";

/** The line numbers, then the code, which scrolls alone. */
export const CODE_BODY = "flex font-mono text-body-md";

/**
 * The code itself, 16px from the frame. Its whitespace, as the line numbers', is important: Tiptap's
 * own unlayered styles would otherwise wrap it in the editor.
 */
export const CODE_TEXT = "min-w-0 flex-1 overflow-x-auto py-4 pe-4 text-ink whitespace-pre!";

/**
 * A block of code, its tokens in their colours, its language and copy button in its corner;
 * plain while `lines` is null (no language, or its grammar not loaded yet).
 *
 * `lines` comes from tokensOf (editor/code.ts), one array of tokens per line of `code`.
 */
export function CodeBlock({
	code,
	language,
	lines,
	start,
	bare,
	className,
}: {
	code: string;
	language: Language | null;
	lines: ThemedToken[][] | null;
	/** The first line's number, for lines out of a longer file; 1 by default. */
	start?: number;
	/** Whether a card around it frames it instead. */
	bare?: boolean;
	className?: string;
}) {
	return (
		<div dir="ltr" className={codeFrame({ bare, className })}>
			<div className={CODE_CORNER}>
				<LanguageName language={language} />
				<CopyCode code={code} />
			</div>
			<div className={CODE_BODY}>
				<LineNumbers code={code} start={start} />
				<pre className={CODE_TEXT}>
					<code>
						<Lines code={code} lines={lines} />
					</code>
				</pre>
			</div>
		</div>
	);
}

/**
 * The code's line numbers, a column beside it that the caret and a selection skip.
 *   "a\nb\n" → 1, 2, 3
 *   "a\nb", from line 42 → 42, 43
 */
export function LineNumbers({ code, start = 1 }: { code: string; start?: number }) {
	const numbers = Array.from({ length: code.split("\n").length }, (_, index) => index + start);
	return (
		<div
			aria-hidden
			contentEditable={false}
			className="shrink-0 p-4 text-end whitespace-pre! text-faint tabular-nums select-none"
		>
			{numbers.join("\n")}
		</div>
	);
}

/** The block's language, in its corner; none for plain text. */
function LanguageName({ language }: { language: Language | null }) {
	if (language === null) return null;
	return <span className="px-2">{language.label}</span>;
}

/**
 * The code, line by line in its colours, each line ended by a line break but the last; as typed
 * while there is nothing to colour it with.
 *   "a\nb" in two lines → [a tokens] "\n" [b tokens]
 */
function Lines({ code, lines }: { code: string; lines: ThemedToken[][] | null }) {
	if (lines === null) return <Shifted text={code} />;
	const last = lines.length - 1;
	return lines.map((tokens, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: a line is its place in the code.
		<Line key={index} tokens={tokens} ends={index < last} />
	));
}

/** One line's tokens, then its line break unless it is the last. */
function Line({ tokens, ends }: { tokens: ThemedToken[]; ends: boolean }) {
	return (
		<>
			{tokens.map((token) => (
				<Token key={token.offset} token={token} />
			))}
			<LineBreak show={ends} />
		</>
	);
}

/** One token, in its colour. */
function Token({ token }: { token: ThemedToken }) {
	return (
		<span style={{ color: token.color }}>
			<Shifted text={token.content} />
		</span>
	);
}

/** Text, its raised and lowered runs set as superscripts and subscripts (editor/shifted.ts). */
function Shifted({ text }: { text: string }) {
	return piecesOf(text).map((piece, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: a piece is its place in the text.
		<Piece key={index} piece={piece} />
	));
}

/** A plain part as it is; a run as its element: { sup "31" } → <sup>31</sup>. */
function Piece({ piece }: { piece: string | Shift }) {
	if (typeof piece === "string") return piece;
	const Tag = piece.tag;
	return <Tag>{piece.plain}</Tag>;
}

/** The break after a line, unless it is the last. */
function LineBreak({ show }: { show: boolean }) {
	if (!show) return null;
	return "\n";
}
