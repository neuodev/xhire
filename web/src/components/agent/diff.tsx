"use client";

import { useTranslations } from "next-intl";

import type { DiffLine, FieldChange } from "@/components/agent/calls";
import { MARK_CLOSE, MARK_OPEN, Markdown } from "@/components/common/markdown";

/**
 * What an edit changed in a job's, an assessment's or a question's text, inline under its call,
 * as Linear shows an issue's edits: each field it changed (named when there are several), as a
 * card of its changed lines, the removed on DESIGN.md's red, the added on its green, no marks,
 * each with the unchanged lines around it; runs of changes apart, a hairline between them.
 *
 *   Description
 *   ┌──────────────────────────────────────────┐
 *   │ Build our APIs.                          │
 *   │ Five years of Go.             (red)      │
 *   │ Three years of Go.            (green)    │
 *   └──────────────────────────────────────────┘
 */
export function Changes({ changes }: { changes: FieldChange[] }) {
	if (changes.length === 0) return null;
	const named = changes.length > 1;
	return (
		<div className="flex flex-col gap-2 ps-6">
			{changes.map((change) => (
				<FieldDiff key={change.field} change={change} named={named} />
			))}
		</div>
	);
}

/** One field's changes: its name above when the call changed several, then its card. */
function FieldDiff({ change, named }: { change: FieldChange; named: boolean }) {
	return (
		<div className="flex flex-col gap-1">
			<FieldName field={change.field} named={named} />
			<div className="overflow-hidden rounded-md bg-card text-body-sm text-ink shadow-card">
				{change.hunks.map((hunk, at) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a saved diff never reorders, and its hunks have no ids.
					<Hunk key={at} lines={hunk} />
				))}
			</div>
		</div>
	);
}

/** The field's name, as the forms name it ("Description", "Brief"); nothing for a call's one field. */
function FieldName({ field, named }: { field: FieldChange["field"]; named: boolean }) {
	const t = useTranslations("agent.fields");
	if (!named) return null;
	return <span className="text-body-sm text-mute">{t(field)}</span>;
}

/**
 * A run of changed lines and the unchanged lines around it, a hairline above all but the first,
 * drawn as its blocks (blocksOf): each stretch of one kind one piece of Markdown, so its heading,
 * paragraphs and list sit apart as they do on their page.
 */
function Hunk({ lines }: { lines: DiffLine[] }) {
	return (
		<div className="not-first:border-t-[0.5px] not-first:border-card-ring">
			{blocksOf(lines).map((block, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a saved diff never reorders, and its blocks have no ids.
				<Block key={at} block={block} />
			))}
		</div>
	);
}

/** Lines of one kind that follow one another, drawn together: as Markdown, or as code. */
type DiffBlock = { kind: DiffLine["kind"]; fenced: boolean; lines: DiffLine[] };

/**
 * A hunk's lines in blocks: each stretch of lines of one kind, and inside a code fence or not
 * (fencedOf), one block, so a removed paragraph with its heading is one piece of Markdown, set as
 * its page sets it, rather than lines each set alone.
 *   same "Intro", removed "## Perks", removed "", removed "- Gym", added "## Benefits"
 *   → [same: Intro], [removed: ## Perks ⏎ ⏎ - Gym], [added: ## Benefits]
 */
export function blocksOf(lines: DiffLine[]): DiffBlock[] {
	const fenced = fencedOf(lines);
	return lines.reduce<DiffBlock[]>((blocks, line, at) => {
		const code = fenced.at(at) === true;
		const last = blocks.at(-1);
		if (last !== undefined && last.kind === line.kind && last.fenced === code)
			last.lines.push(line);
		else blocks.push({ kind: line.kind, fenced: code, lines: [line] });
		return blocks;
	}, []);
}

/**
 * Whether each line of a hunk is code: a fence (```) or a line between two. Code is shown as
 * written, as a block may hold part of a fence only (a changed line inside it): a fence on its
 * own would draw an empty code block. A hunk that starts inside a fence it doesn't show reads its
 * lines as Markdown.
 *   ["Run it:", "```sh", "pnpm dev", "```", "Done."] → [no, yes, yes, yes, no]
 */
export function fencedOf(lines: DiffLine[]): boolean[] {
	return lines.reduce<{ inside: boolean; fenced: boolean[] }>(
		({ inside, fenced }, line) => {
			const fence = line.text.trimStart().startsWith("```");
			fenced.push(inside || fence);
			return { inside: fence ? !inside : inside, fenced };
		},
		{ inside: false, fenced: [] },
	).fenced;
}

/** The background a line of each kind sits on: none when unchanged, red removed, green added. */
const BACKGROUND: Record<DiffLine["kind"], string> = {
	same: "",
	removed: "bg-diff-remove",
	added: "bg-diff-add",
};

/**
 * One block of a diff on its kind's colour, 12px in from each side and 6px above and below:
 * Markdown, as the text reads on its page (bold, links, headings, lists, the space between
 * them), or code as written inside a fence. The colour alone says what changed. A block of blank
 * lines only (the gap between two paragraphs) draws nothing: the blocks' own spacing stands for
 * it. Each paragraph takes its own direction from its text (Markdown's dir="auto"), so an English
 * one reads left to right on the Arabic page.
 *
 * The label a screen reader hears (Kind) sits outside the text, which it would otherwise turn
 * right to left on the Arabic page ("أُضيف:" first), and in a `relative` block, so it is placed in
 * the block rather than against the page, which it would stretch past the screen.
 */
function Block({ block }: { block: DiffBlock }) {
	if (block.lines.every((line) => line.text.trim() === "")) return null;
	return (
		<div className={`relative px-3 py-1.5 ${BACKGROUND[block.kind]}`}>
			<Kind kind={block.kind} />
			<BlockBody block={block} />
		</div>
	);
}

/** The shade the words that changed take inside a line of each kind (a stronger step of its colour). */
const WORD: Record<DiffLine["kind"], string> = {
	same: "",
	removed: "bg-diff-remove-word",
	added: "bg-diff-add-word",
};

/**
 * A block's Markdown at the panel's size, its paragraphs, headings and lists spaced as the editor
 * spaces them on their page, with none before its first or after its last: the block's own
 * padding holds it apart from the next.
 */
const BLOCK_TEXT = "text-body-md *:first:mt-0 *:last:mb-0";

/**
 * A block's body: code as written, monospace, left to right, line under line; else its lines as
 * one piece of Markdown, the words that changed (their parts) on a stronger shade of its colour,
 * as a <mark> whose own yellow is dropped.
 */
function BlockBody({ block }: { block: DiffBlock }) {
	const shade = `rounded-xs text-inherit ${WORD[block.kind]}`;
	if (block.fenced)
		return (
			<p dir="ltr" className="whitespace-pre-wrap wrap-break-word font-mono text-body-sm leading-6">
				{block.lines.map(({ text }) => text).join("\n")}
			</p>
		);
	const source = block.lines.map(sourceOf).join("\n");
	return <Markdown value={source} marked={shade} className={BLOCK_TEXT} />;
}

/**
 * A line's Markdown, its changed parts between the marks Markdown draws in a class (MARK_OPEN,
 * MARK_CLOSE); a line with no parts as it is (one with no counterpart, or kept before there were
 * parts: its colour says it changed).
 *   added parts ["around ", "six" changed, " years"] → "around \uE000six\uE001 years"
 */
function sourceOf(line: DiffLine): string {
	if (line.parts === undefined) return line.text;
	return line.parts
		.map(({ text, changed }) => (changed ? `${MARK_OPEN}${text}${MARK_CLOSE}` : text))
		.join("");
}

/** What a changed line is, said to a screen reader, which sees no colour; nothing when unchanged. */
function Kind({ kind }: { kind: DiffLine["kind"] }) {
	const t = useTranslations("agent.diff");
	if (kind === "same") return null;
	return <span className="sr-only">{t(kind)}</span>;
}
