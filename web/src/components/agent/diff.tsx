"use client";

import { useTranslations } from "next-intl";

import type { DiffLine, FieldChange } from "@/components/agent/calls";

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

/** A run of changed lines and the unchanged lines around it, a hairline above all but the first. */
function Hunk({ lines }: { lines: DiffLine[] }) {
	return (
		<div className="py-1 not-first:border-t-[0.5px] not-first:border-card-ring">
			{lines.map((line, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a saved diff never reorders, and its lines have no ids.
				<Line key={at} line={line} />
			))}
		</div>
	);
}

/** The background a line of each kind sits on: none when unchanged, red removed, green added. */
const BACKGROUND: Record<DiffLine["kind"], string> = {
	same: "",
	removed: "bg-diff-remove",
	added: "bg-diff-add",
};

/**
 * One line of a diff: its text as written on its kind's colour, 12px in from each side, wrapping.
 * The colour alone says what changed. An empty line keeps a line's height, as the blank between
 * two paragraphs.
 *
 * The text takes its own direction (dir="auto"), and only the text does: the label a screen
 * reader hears (Kind) sits outside it, as dir="auto" follows the first letter it holds, and the
 * Arabic page's "أُضيف:" would otherwise turn every English line right to left.
 *   "Five years of Go." → left to right, on either page;  "خمس سنوات" → right to left
 *
 * The line is `relative`, so that label (sr-only, positioned absolutely) is placed in the line.
 * Without it, the label is placed against the page, at the spot its line has in the
 * conversation's scrolled list, and stretches the page past the screen.
 */
function Line({ line }: { line: DiffLine }) {
	return (
		<div className={`relative min-h-6 px-3 leading-6 ${BACKGROUND[line.kind]}`}>
			<Kind kind={line.kind} />
			<p dir="auto" className="whitespace-pre-wrap wrap-break-word">
				<LineText line={line} />
			</p>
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
 * A line's text: in its parts when it has them, the words that changed on a stronger shade of
 * the line's colour, so two words edited in a paragraph show as those two words; else whole,
 * the line's colour alone saying it changed (a line with no counterpart, or a diff kept before
 * there were parts).
 *   added "around **five years** of" → around [**]five years[**] of
 */
function LineText({ line }: { line: DiffLine }) {
	if (line.parts === undefined) return line.text;
	return line.parts.map((part, at) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: a saved line's parts never reorder, and have no ids.
		<Part key={at} text={part.text} changed={part.changed} shade={WORD[line.kind]} />
	));
}

/** A piece of a line: as it is when kept, on the stronger shade when it is what changed. */
function Part({ text, changed, shade }: { text: string; changed: boolean; shade: string }) {
	if (!changed) return text;
	return <span className={`rounded-xs ${shade}`}>{text}</span>;
}

/** What a changed line is, said to a screen reader, which sees no colour; nothing when unchanged. */
function Kind({ kind }: { kind: DiffLine["kind"] }) {
	const t = useTranslations("agent.diff");
	if (kind === "same") return null;
	return <span className="sr-only">{t(kind)}</span>;
}
