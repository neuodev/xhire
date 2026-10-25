import { cx } from "class-variance-authority";
import type { ThemedToken } from "shiki/core";

import type { Language } from "@/editor/code";

/**
 * A code block as we show it read-only, the same everywhere: in a reply, a document, a published
 * post, and around the editor's own code (editor/block.tsx), which shares its frame. Pure
 * markup, so a server page can render it too.
 */

/**
 * DESIGN.md's code-block: white on its hairline, 12px corners, Geist Mono at 14px on 20px lines.
 * Code reads left to right in either language; a long line scrolls inside the block, whose
 * corners clip the scrollbar.
 */
export const CODE_FRAME =
	"overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-start";

/**
 * The strip along the block's top, holding its language at its end: named here, 12px in; chosen
 * in the editor, from a menu whose own padding brings its name to the same place.
 */
export const CODE_HEAD = "flex h-8 items-center justify-end font-sans text-body-sm text-mute";

/** The code itself, 16px from the frame: below the strip when there is one, else all round. */
export const CODE_TEXT = "overflow-x-auto px-4 pb-4 font-mono text-body-md text-ink";

/**
 * A block of code, its language named in its top strip and its tokens in their colours; plain
 * while `lines` is null (no language, or its grammar not loaded yet).
 *
 * `lines` comes from tokensOf (editor/code.ts), one array of tokens per line of `code`.
 */
export function CodeBlock({
	code,
	language,
	lines,
	className,
}: {
	code: string;
	language: Language | null;
	lines: ThemedToken[][] | null;
	className?: string;
}) {
	return (
		<div dir="ltr" className={cx(CODE_FRAME, className)}>
			<LanguageName language={language} />
			<pre data-headless={language === null} className={cx(CODE_TEXT, "data-[headless=true]:pt-4")}>
				<code>
					<Lines code={code} lines={lines} />
				</code>
			</pre>
		</div>
	);
}

/** The block's language, in its top strip; no strip for code in none. */
function LanguageName({ language }: { language: Language | null }) {
	if (language === null) return null;
	return <div className={cx(CODE_HEAD, "px-3")}>{language.label}</div>;
}

/**
 * The code, line by line in its colours, each line ended by a line break but the last; as typed
 * while there is nothing to colour it with.
 *   "a\nb" in two lines → [a tokens] "\n" [b tokens]
 */
function Lines({ code, lines }: { code: string; lines: ThemedToken[][] | null }) {
	if (lines === null) return code;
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

function Token({ token }: { token: ThemedToken }) {
	return <span style={{ color: token.color }}>{token.content}</span>;
}

function LineBreak({ show }: { show: boolean }) {
	if (!show) return null;
	return "\n";
}
