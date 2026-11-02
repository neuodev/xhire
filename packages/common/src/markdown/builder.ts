/**
 * Declarative Markdown documents, for files a person reads: a document is its blocks, and a section
 * nested in a section is a heading one level deeper, so no level is ever counted by hand.
 * Declarations fail early: a title Markdown cannot hold, or sections nested past its deepest heading.
 *
 *   md.document("Plan",
 *     md.text("A token bucket."),
 *     md.section("code-reading",
 *       md.field("Truth", "Nothing caps the tokens."),
 *       md.when(lines, (code) => md.code(code)),
 *     ),
 *   ).print()
 *   → # Plan\n\nA token bucket.\n\n## code-reading\n\n**Truth:** Nothing caps the tokens.\n\n```…
 */

/** What a block of each kind holds. */
type Blocks = {
	text: { text: string };
	list: { items: readonly string[] };
	code: { text: string; language: string };
	section: { title: string; parts: readonly Part[] };
};

/** A block of a document, which only the builder makes: Block<"code"> is a code block. */
export type Block<K extends keyof Blocks = keyof Blocks> = {
	[P in K]: { kind: P } & Blocks[P];
}[K];

/** What a section holds: a block, or null for one left out (`md.when`), which leaves no gap. */
export type Part = Block | null;

/** A whole document, printed as Markdown. */
export type Document = { print(): string };

/** The deepest heading Markdown has: ######. */
const MAX_LEVEL = 6;

/** The fewest backticks a code block is fenced with. */
const MIN_FENCE = 3;

/** One line that neither starts a heading itself nor has outer whitespace. */
const TITLE = /^[^\s#](?:[^\n]*\S)?$/u;

/**
 * A fence longer than any run of backticks in the code, so a code block holding one is not closed
 * by it:
 *   "const a = 1;"   → ```
 *   "```ts\n```"     → ````
 */
function buildFence(text: string): string {
	/** The length of each run of backticks in the text. */
	const runs = [...text.matchAll(/`+/gu)].map((match) => match.toString().length);
	return "`".repeat(Math.max(MIN_FENCE, ...runs.map((run) => run + 1)));
}

/** A code block, fenced to hold its text: ```ts\nconst a = 1;\n```. */
function printCode({ text, language }: Block<"code">): string {
	const fence = buildFence(text);
	return `${fence}${language}\n${text}\n${fence}`;
}

/**
 * A section, under its heading at `level`, the sections in it one deeper; one past the deepest
 * heading throws, and one with nothing in it is its heading alone:
 *   level 2, "code-reading", [text "a"] → "## code-reading\n\na"
 */
function printSection({ title, parts }: Block<"section">, level: number): string {
	if (level > MAX_LEVEL) throw new Error(`Markdown has no heading deeper than ${MAX_LEVEL}`);
	const heading = `${"#".repeat(level)} ${title}`;
	const body = printParts(parts, level + 1);
	if (body === "") return heading;
	return `${heading}\n\n${body}`;
}

/** Prints each kind of block, by its kind: a kind added without one does not compile. */
const PRINTERS: { [K in keyof Blocks]: (block: Block<K>, level: number) => string } = {
	text: ({ text }) => text,
	list: ({ items }) => items.map((item) => `- ${item}`).join("\n"),
	code: printCode,
	section: printSection,
};

/** One block, by its kind's printer. */
function printBlock<K extends keyof Blocks>(block: Block<K>, level: number): string {
	const printer: (typeof PRINTERS)[K] = PRINTERS[block.kind];
	return printer(block, level);
}

/**
 * The parts, at a heading `level`, a blank line between them, what is left out leaving no gap:
 *   [text "a", null, text "b"] → "a\n\nb"
 */
function printParts(parts: readonly Part[], level: number): string {
	return parts
		.filter((part) => part !== null)
		.map((part) => printBlock(part, level))
		.join("\n\n");
}

/** Where documents start, and the blocks they are made of. */
export const md = {
	/** A whole document, its title the one top heading: md.document("Plan", md.text("…")). */
	document(title: string, ...parts: readonly Part[]): Document {
		const root = md.section(title, ...parts);
		return { print: () => printBlock(root, 1) };
	},

	/** A section, whose heading is one level deeper than the section it is in. */
	section(title: string, ...parts: readonly Part[]): Block {
		if (!TITLE.test(title)) throw new Error(`Markdown title ${title} is invalid`);
		return { kind: "section", title, parts };
	},

	/** A paragraph, its text as it is. */
	text(text: string): Block {
		return { kind: "text", text };
	},

	/** A paragraph that names its value: md.field("Truth", "…") → **Truth:** …. */
	field(label: string, value: string): Block {
		return md.text(`**${label}:** ${value}`);
	},

	/** A bulleted list: md.list(["a", "b"]) → - a\n- b; an empty one is left out. */
	list(items: readonly string[]): Part {
		if (items.length === 0) return null;
		return { kind: "list", items };
	},

	/** A code block, in a language when it is known: md.code("const a = 1;", "ts"). */
	code(text: string, language = ""): Block {
		return { kind: "code", text, language };
	},

	/**
	 * A block that only a value makes, left out without it, the value narrowed for the block:
	 *   md.when(question.truth, (truth) => md.field("Truth", truth))
	 *   "Nothing caps it." → **Truth:** Nothing caps it.
	 *   null               → nothing, and no gap
	 */
	when<T>(value: T | null | undefined, block: (present: T) => Block): Part {
		if (value === null || value === undefined) return null;
		return block(value);
	},
};
