import { color } from "@/shared/theme";

type Kind = "comment" | "keyword" | "type" | "call" | "plain";
type Piece = { kind: Kind; text: string };

/**
 * Syntax colours in DESIGN.md's accents, as a light editor theme draws them: keywords violet,
 * function names blue, types magenta, comments muted, everything else ink.
 */
const TINT: Record<Kind, string> = {
	comment: "mute",
	keyword: "violet",
	type: "magenta",
	call: "link",
	plain: "ink",
};

/** The TypeScript and Go keywords and types the film's snippets use. */
const KEYWORDS = new Set(["function", "const", "return", "type", "export", "func", "for", "range"]);
/** The TypeScript and Go types the film's snippets use. */
const TYPES = new Set(["string", "number", "int"]);

/**
 * A line split into coloured pieces. A comment runs to the line's end; otherwise words are
 * checked one by one, and a word right before "(" is a function name.
 * Example: "  const result: string[] = [];" gives "  ", "const" (keyword), " ", "result",
 * ": ", "string" (type), "[] = [];".
 */
function tokens(line: string): Piece[] {
	const comment = line.indexOf("//");
	const code = comment === -1 ? line : line.slice(0, comment);
	const pieces = (code.match(/\w+|\W+/g) ?? []).map((part, index, parts): Piece => {
		if (KEYWORDS.has(part)) return { kind: "keyword", text: part };
		if (TYPES.has(part)) return { kind: "type", text: part };
		if (/^\w+$/.test(part) && parts.at(index + 1)?.startsWith("(")) {
			return { kind: "call", text: part };
		}
		return { kind: "plain", text: part };
	});
	if (comment === -1) return pieces;
	return [...pieces, { kind: "comment", text: line.slice(comment) }];
}

/** One line of code in its syntax colours. */
export function Highlighted({ line }: { line: string }) {
	return (
		<span style={{ position: "relative" }}>
			{tokens(line).map((piece, index) => (
				<Token
					// A line's tokens never reorder, so their place is a stable key.
					// biome-ignore lint/suspicious/noArrayIndexKey: see above
					key={index}
					piece={piece}
				/>
			))}
		</span>
	);
}

function Token({ piece }: { piece: Piece }) {
	return <span style={{ color: color(TINT[piece.kind]) }}>{piece.text}</span>;
}
