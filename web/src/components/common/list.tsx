import { cva } from "class-variance-authority";
import Link from "next/link";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";

/**
 * A list view, as Linear lays one out across its panel, under the navbar: a bar of chips that
 * filter it, a group row saying how many it holds and in what order, then one dense row per item,
 * edge to edge, with hairlines between them.
 *
 *   (All 12) (Drafts 3) (Scheduled 1) (Published 8)
 *   ─────────────────────────────────────────────────────────────
 *   12 posts   The last changed first.
 *   ○  How we hire in a week   /blog/hiring          EN AR   11 Oct
 *   ●  Hiring in Egypt          /blog/egypt                   9 Oct
 */

/** The bar of chips over the list. */
export function ListBar({ children }: { children: ReactNode }) {
	return (
		<nav className="flex flex-wrap items-center gap-1 border-b border-hairline px-6 py-2.5">
			{children}
		</nav>
	);
}

/**
 * A chip of the bar: a link to the list filtered, with how many it holds after its label, filled
 * while it is the one shown.
 *   <ChipLink href="/admin/blog?status=draft" label="Drafts" count={3} active={false} track="…" />
 */
export function ChipLink({
	href,
	label,
	count,
	active,
	track,
}: {
	href: string;
	label: string;
	count: number;
	active: boolean;
	track: string;
}) {
	/** The chip of the list shown is the current page's. */
	const current = active ? "page" : undefined;
	return (
		<Link
			href={href}
			data-track={track}
			aria-current={current}
			className="flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-label-sm text-mute transition-colors hover:bg-hairline-soft hover:text-ink aria-[current=page]:bg-hairline aria-[current=page]:text-ink"
		>
			{label}
			<span className="text-faint">{count}</span>
		</Link>
	);
}

/**
 * The list's group row, which stays under the navbar as the list scrolls: how many it holds, then
 * what they are or in what order, in grey.
 *   <ListHeader count="12 posts" detail="The last changed first." />
 */
export function ListHeader({ count, detail }: { count: string; detail: string }) {
	return (
		<div className="sticky top-12 z-[5] flex h-10 items-center gap-3 border-b border-hairline bg-hairline-soft px-6 backdrop-blur">
			<span className="shrink-0 text-label-sm text-ink">{count}</span>
			<span className="truncate text-body-sm text-mute">{detail}</span>
		</div>
	);
}

/** The rows, with hairlines between them. */
export function ListRows({ children }: { children: ReactNode }) {
	return <ul className="flex flex-col divide-y divide-hairline">{children}</ul>;
}

/**
 * A row's line: its parts in a row, 44 px high, lit on hover. `muted` dims one that no longer
 * counts (a revoked token).
 *   rowVariants() → a row;  rowVariants({ muted: true }) → a dimmed one
 */
export const rowVariants = cva(
	"group flex h-11 items-center gap-3 px-6 transition-colors hover:bg-hairline-soft",
	{
		variants: { muted: { true: "opacity-60", false: "" } },
		defaultVariants: { muted: false },
	},
);

/**
 * A list in its shape while it loads: its chips' bar when it has one (a key per chip), its group
 * row, and a placeholder row per key of `rows`; `label` says it loads, to screen readers only.
 *   <ListSkeleton chips={["all", "draft"]} rows={["one", "two"]} label="Loading the posts" />
 */
export function ListSkeleton({
	chips,
	rows,
	label,
}: {
	chips?: string[];
	rows: string[];
	label: string;
}) {
	return (
		<section role="status" className="flex flex-col">
			<span className="sr-only">{label}</span>
			<ChipsSkeleton chips={chips} />
			<div className="flex h-10 items-center gap-3 border-b border-hairline bg-hairline-soft px-6">
				<Skeleton className="h-3.5 w-16" />
				<Skeleton className="h-3 w-48" />
			</div>
			<ListRows>
				{rows.map((row) => (
					<RowSkeleton key={row} />
				))}
			</ListRows>
		</section>
	);
}

/** The bar of chips while it loads; none for a list without one. */
function ChipsSkeleton({ chips }: { chips: string[] | undefined }) {
	if (chips === undefined) return null;
	return (
		<ListBar>
			{chips.map((chip) => (
				<Skeleton key={chip} className="h-7 w-20 rounded-sm" />
			))}
		</ListBar>
	);
}

/** One row while it loads: its icon, its name and a line of grey, and its date at the end. */
function RowSkeleton() {
	return (
		<li className="flex h-11 items-center gap-3 px-6">
			<Skeleton className="size-4 rounded-full" />
			<Skeleton className="h-3.5 w-48" />
			<Skeleton className="h-3 w-64" />
			<Skeleton className="ms-auto h-3 w-12" />
		</li>
	);
}

/** What a list says while it holds nothing: a line, centred, in grey. */
export function ListNone({ text }: { text: string }) {
	return <p className="px-6 py-14 text-center text-body-md text-mute">{text}</p>;
}
