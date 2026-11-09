"use client";

import { ChevronRight, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	type KeyboardEvent,
	type ReactNode,
	type SyntheticEvent,
	useEffect,
	useRef,
	useState,
} from "react";

import { ARROW_ITEM } from "@/components/common/arrows";
import { Button } from "@/components/common/button";

/**
 * A JSON value as a tree that folds, as xsocial's desktop app shows a transcript: each object
 * and array a row of its own that opens and closes (the browser's <details>, so nothing tracks
 * what is open), its count after its name ({3}, [6]), its children indented along a hairline.
 * Strings are quoted, and keys and values take DESIGN.md's code syntax colours (Label, Leaf). How
 * far it is open is its Fold (useFold), which the buttons that expand and collapse it all
 * (FoldAll) share, so they sit wherever the page puts them, beside its other actions.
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
	const box = useRef<HTMLDivElement>(null);
	const tree = useRef<HTMLDivElement>(null);

	/**
	 * Focus on the root's row when the tree is drawn again while focus is in it, as expand or
	 * collapse all does (fold.drawn): its rows are drawn anew, dropping the row in focus, so the
	 * keys go on from its root; without scrolling to it, as it is the tree's first row. A tree
	 * first drawn leaves focus where it is, so browsing a list beside it with the keys
	 * (common/arrows.ts) is not pulled into each tree it shows.
	 */
	// biome-ignore lint/correctness/useExhaustiveDependencies: focuses again each time the rows are drawn again.
	useEffect(() => {
		if (!box.current?.contains(document.activeElement)) return;
		tree.current?.querySelector<HTMLElement>(ROW)?.focus({ preventScroll: true });
	}, [fold.drawn]);

	return (
		<div ref={box} dir="ltr" className="relative">
			<div
				ref={tree}
				role="tree"
				className="overflow-x-auto font-mono text-body-sm"
				onKeyDown={moveInTree}
			>
				<Node key={fold.drawn} label={null} value={value} depth={0} open={fold.open} />
			</div>
			<RootActions>{actions}</RootActions>
		</div>
	);
}

/** What marks a tree's row, an object's or array's (its <summary>) or a value's, for the keys. */
const ROW = "[data-row]";

/**
 * Moves through the tree from the row in focus, as a file tree does (the root's row is reached
 * with Tab, a click focuses any row), the keys the page's direction aside, as the tree is always
 * left to right:
 *   ↓ / ↑        the next or previous row shown, into and out of open objects
 *   →            opens a closed object or array; on an open one, goes to its first child
 *   ←            closes an open one; on anything else, goes to the row it sits in
 *   Home / End   the first or last row shown
 * Enter and Space open and close a row, as its <summary> always does. A key handled here does not
 * also scroll the page. One that leads past the tree's edge (↑ on its first row, ← on its root's,
 * ↓ on its last) is left unhandled, so a screen's arrow keys (common/arrows.ts) take it on to what
 * is beside the tree.
 */
function moveInTree(event: KeyboardEvent<HTMLDivElement>) {
	const row = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>(ROW) : null;
	if (row === null) return;
	const target = targetOf(event.currentTarget, row, event.key);
	if (target === undefined) return;
	event.preventDefault();
	if (target !== null) follow(target);
}

/**
 * Moves focus to the row, and the panel with it: the row is scrolled to only as far as needed,
 * stopping short of the panel's edge by its scroll margin (ROW_FOCUS), so moving down the tree
 * keeps the rows after it in sight rather than at the very bottom.
 */
function follow(row: HTMLElement) {
	row.focus({ preventScroll: true });
	row.scrollIntoView({ block: "nearest" });
}

/**
 * Brings an object or array the user just opened, by a click or a key, into sight with as much of
 * what it holds as fits: all of it when it fits below its row, otherwise its row at the top. Only
 * one whose row is in focus moves the panel, the one acted on; those the tree opens as it is drawn
 * (its fold) stay where they are.
 */
function revealOpened(event: SyntheticEvent<HTMLDetailsElement>) {
	const branch = event.currentTarget;
	if (!branch.open) return;
	if (document.activeElement !== branch.querySelector(":scope > summary")) return;
	branch.scrollIntoView({ block: "nearest" });
}

/**
 * Where a key takes focus from the row: the row to focus; null when it acted in place (opened or
 * closed the row); undefined for a key the tree does not handle, or a move past either end.
 */
function targetOf(
	tree: HTMLElement,
	row: HTMLElement,
	key: string,
): HTMLElement | null | undefined {
	const rows = shownRows(tree);
	const at = rows.indexOf(row);
	const branch = branchOf(row);
	switch (key) {
		case "ArrowDown":
			return rows.at(at + 1);
		case "ArrowUp":
			return at === 0 ? undefined : rows.at(at - 1);
		case "Home":
			return rows.at(0);
		case "End":
			return rows.at(-1);
		case "ArrowRight":
			if (branch === null) return undefined;
			if (!branch.open) return toggled(branch, true);
			return rows.at(at + 1);
		case "ArrowLeft":
			if (branch?.open === true) return toggled(branch, false);
			return parentRow(row);
		default:
			return undefined;
	}
}

/** Opens or closes an object's or array's row, focus staying on it: null, as targetOf says. */
function toggled(branch: HTMLDetailsElement, open: boolean): null {
	branch.open = open;
	return null;
}

/**
 * The tree's rows a reader sees now, in order: those inside a closed object are not drawn
 * (checkVisibility), so ↓ steps over them.
 */
function shownRows(tree: HTMLElement): HTMLElement[] {
	return [...tree.querySelectorAll<HTMLElement>(ROW)].filter((row) => row.checkVisibility());
}

/** The object's or array's <details> a row opens and closes; null for a value's row. */
function branchOf(row: HTMLElement): HTMLDetailsElement | null {
	const parent = row.parentElement;
	if (row.tagName !== "SUMMARY" || !(parent instanceof HTMLDetailsElement)) return null;
	return parent;
}

/**
 * The row of the object or array a row sits in: its <details>'s own row (<summary>); undefined
 * for the root's row, which sits in none.
 *   a value's row → the row of the <details> around it
 *   an object's row → the row of the <details> around its own
 */
function parentRow(row: HTMLElement): HTMLElement | undefined {
	const own = branchOf(row);
	const around = (own ?? row).parentElement?.closest("details");
	const summary = around?.querySelector<HTMLElement>(":scope > summary");
	if (summary === null || summary === undefined) return undefined;
	return summary;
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

/**
 * A row in focus, as the keys and clicks move it, whichever moved it last: filled as a hovered row
 * is, ringed in the link colour inside its edge. Inside, as an inset shadow, since the tree scrolls
 * sideways and its box clips anything drawn past a row's edge, an outline or ring included. A row
 * scrolled to (moveInTree) stops 96px from the panel's edge (scroll-my-24), about four rows, so
 * what comes next stays in sight as the keys move on.
 */
const ROW_FOCUS =
	"scroll-my-24 rounded-sm outline-none hover:bg-ghost-hover focus:bg-ghost-hover focus:shadow-[inset_0_0_0_1px_var(--link)]";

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
	/** The root's row is the tree's one stop for Tab; the keys move between the rest (moveInTree). */
	const tabIndex = depth === 0 ? 0 : -1;
	if (entries === null) {
		return (
			<div
				data-row
				{...ARROW_ITEM}
				role="treeitem"
				tabIndex={tabIndex}
				className={`whitespace-pre-wrap wrap-break-word ps-5 ${ROW_FOCUS}`}
			>
				<Label label={label} />
				<Leaf value={value} />
			</div>
		);
	}
	return (
		<details open={depth < open} onToggle={revealOpened}>
			<summary
				data-row
				{...ARROW_ITEM}
				role="treeitem"
				tabIndex={tabIndex}
				className={`flex cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden ${ROW_FOCUS}`}
			>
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

/** An object's key or an array's index in the property colour, its colon in the text's. */
function Label({ label }: { label: string | null }) {
	if (label === null) return null;
	return (
		<span>
			<span className="text-syntax-property">{label}</span>
			<span className="text-body">: </span>
		</span>
	);
}

/**
 * A value with no children, coloured by its JSON type:
 *   "text"        → the string colour, quoted
 *   3             → the number colour
 *   true, false   → the keyword colour
 *   null          → the keyword colour, as undefined is too (JSON has only null)
 */
function Leaf({ value }: { value: unknown }) {
	if (typeof value === "string")
		return <span className="text-syntax-string">{JSON.stringify(value)}</span>;
	if (typeof value === "number") return <span className="text-syntax-number">{value}</span>;
	if (value === null || value === undefined)
		return <span className="text-syntax-keyword">null</span>;
	return <span className="text-syntax-keyword">{String(value)}</span>;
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
