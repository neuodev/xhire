"use client";

import { ChevronRight, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/common/button";

/**
 * A JSON value as a tree that folds, as xsocial's desktop app shows a transcript: each object
 * and array a row of its own that opens and closes (the browser's <details>, so nothing tracks
 * what is open), its count after its name ({3}, [6]), its children indented along a hairline.
 * Strings are quoted, numbers and booleans in the link colour, null faint. How far it is open
 * is its Fold (useFold), which the buttons that expand and collapse it all (FoldAll) share, so
 * they sit wherever the page puts them, beside its other actions.
 *
 * `actions` (expand and collapse all, copy, download) sit at the end of the root's row, on the
 * line of its count, as Linear puts a row's actions at its end.
 *
 *   const fold = useFold(1);
 *   <Json value={{ a: 1, b: [true, null] }} fold={fold} actions={<FoldAll value={value} fold={fold} />} />
 *   ▾ {2}                                   ⇕ ⇳
 *       a: 1
 *     ▸ b: [2]
 */
export function Json({
	value,
	fold,
	actions,
}: {
	value: unknown;
	fold: Fold;
	actions?: ReactNode;
}) {
	return (
		<div dir="ltr" className="relative">
			<div className="overflow-x-auto font-mono text-body-sm">
				<Node key={fold.drawn} label={null} value={value} depth={0} open={fold.open} />
			</div>
			<RootActions>{actions}</RootActions>
		</div>
	);
}

/**
 * The tree's actions at the end of its root's row, beside rather than inside it, so a press on
 * one does not fold the row. 24px buttons on a 16px row (its 16px chevron and line): drawn 4px
 * above it, centred on it, (24 − 16) / 2 = 4px. They sit outside the tree's scrolling box, which
 * would clip those 4px (a box scrolling sideways clips above and below too).
 */
function RootActions({ children }: { children: ReactNode }) {
	if (children === undefined || children === null) return null;
	return <div className="absolute end-0 -top-1 flex items-center gap-0.5">{children}</div>;
}

/**
 * How far a tree is open: `open` levels (0 none, 1 the root's children shown, Infinity all),
 * and a count of how often a button set it, which draws the tree again (its `key`), so the
 * buttons win over what was folded by hand.
 */
export type Fold = { open: number; drawn: number; expand(): void; collapse(): void };

/** A tree's Fold, starting `open` levels open. */
export function useFold(open: number): Fold {
	const [levels, setLevels] = useState({ open, drawn: 0 });
	const show = (next: number) => setLevels(({ drawn }) => ({ open: next, drawn: drawn + 1 }));
	return {
		...levels,
		expand: () => show(Number.POSITIVE_INFINITY),
		collapse: () => show(0),
	};
}

/**
 * Expand all and collapse all, as two small icon buttons (24px, 14px icons, as Linear's row
 * actions) for the caller's row of actions, for a value with children; nothing for a lone
 * string or number.
 */
export function FoldAll({ value, fold }: { value: unknown; fold: Fold }) {
	const t = useTranslations("inspect");
	if (children(value) === null) return null;
	return (
		<>
			<Button
				variant="ghost"
				size="icon-sm"
				track="expand-json"
				aria-label={t("expand")}
				title={t("expand")}
				onClick={fold.expand}
			>
				<ChevronsUpDown className="size-3.5" />
			</Button>
			<Button
				variant="ghost"
				size="icon-sm"
				track="collapse-json"
				aria-label={t("collapse")}
				title={t("collapse")}
				onClick={fold.collapse}
			>
				<ChevronsDownUp className="size-3.5" />
			</Button>
		</>
	);
}

/** A value under its name: a row that folds for an object or array, a line for anything else. */
function Node({
	label,
	value,
	depth,
	open,
}: {
	label: string | null;
	value: unknown;
	depth: number;
	open: number;
}) {
	const entries = children(value);
	if (entries === null) {
		return (
			<div className="whitespace-pre-wrap break-words ps-5">
				<Label label={label} />
				<Leaf value={value} />
			</div>
		);
	}
	return (
		<details open={depth < open}>
			<summary className="flex cursor-pointer list-none items-center gap-1 rounded-sm hover:bg-hairline-soft [&::-webkit-details-marker]:hidden">
				<Chevron />
				<Label label={label} />
				<span className="text-faint">{summary(value, entries.length)}</span>
			</summary>
			<div className="ms-2 border-hairline border-s ps-2">
				{entries.map(([key, child]) => (
					<Node key={key} label={key} value={child} depth={depth + 1} open={open} />
				))}
			</div>
		</details>
	);
}

/**
 * A row's fold marker, turned down while its own <details> is open. It asks of its own row
 * (details[open] > summary > it), not of any open row above it as Tailwind's group-open would:
 * inside an open row, a folded child would otherwise point down too.
 */
function Chevron() {
	return (
		<ChevronRight className="size-4 shrink-0 text-mute transition-transform [details[open]>summary>&]:rotate-90" />
	);
}

function Label({ label }: { label: string | null }) {
	if (label === null) return null;
	return <span className="text-ink">{label}: </span>;
}

/** A value with no children: a string quoted, null faint, a number or boolean in link colour. */
function Leaf({ value }: { value: unknown }) {
	if (typeof value === "string") return <span className="text-body">{JSON.stringify(value)}</span>;
	if (value === null || value === undefined) return <span className="text-faint">null</span>;
	return <span className="text-link">{String(value)}</span>;
}

/**
 * A value's children as [name, child] pairs: an array's by index, an object's by key; null for
 * anything else.
 *   [7, 8]      → [["0", 7], ["1", 8]]
 *   { a: 1 }    → [["a", 1]]
 *   "text", 3   → null
 */
export function children(value: unknown): [string, unknown][] | null {
	if (Array.isArray(value)) return value.map((child, index) => [String(index), child]);
	if (typeof value === "object" && value !== null) return Object.entries(value);
	return null;
}

/** An object's or array's count, as its row shows it: [6] for an array, {3} for an object. */
function summary(value: unknown, count: number): string {
	if (Array.isArray(value)) return `[${count}]`;
	return `{${count}}`;
}
