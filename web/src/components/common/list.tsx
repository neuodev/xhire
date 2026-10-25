import { cva } from "class-variance-authority";
import { CircleCheck, CircleDashed, Clock } from "lucide-react";
import Link from "next/link";
import { useFormatter } from "next-intl";
import type { MouseEvent, ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { Tooltip } from "@/components/common/tooltip";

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
 * A chip of the bar: a link to the list filtered, with how many it holds after its label when it
 * is told (a list that does not count them, as the vault's environments, leaves it out), filled
 * while it is the one shown.
 *   <ChipLink href="/admin/blog?status=draft" label="Drafts" count={3} active={false} track="…" />
 *   <ChipLink href="/admin/vault?env=local" label="Local" active track="…" />
 */
export function ChipLink({
	href,
	label,
	count,
	active,
	track,
	onClick,
}: {
	href: string;
	label: string;
	count?: number;
	active: boolean;
	track: string;
	/** Run on a click, for a list that leads there itself (the vault's, in a transition). */
	onClick?(event: MouseEvent<HTMLAnchorElement>): void;
}) {
	/** The chip of the list shown is the current page's. */
	const current = active ? "page" : undefined;
	return (
		<Link
			href={href}
			data-track={track}
			aria-current={current}
			onClick={onClick}
			className="flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-label-sm text-mute transition-colors hover:bg-hairline-soft hover:text-ink aria-[current=page]:bg-hairline aria-[current=page]:text-ink"
		>
			{label}
			<Count count={count} />
		</Link>
	);
}

/** How many a chip holds, in grey; nothing when it is not told. */
function Count({ count }: { count: number | undefined }) {
	if (count === undefined) return null;
	return <span className="text-faint">{count}</span>;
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

/** Each status's icon, as Linear marks an issue's: dashed for a draft, a clock, a check. */
const STATUS_ICONS = { draft: CircleDashed, scheduled: Clock, published: CircleCheck };

/**
 * Where a row's item stands (a post, an assessment), as its icon at the row's start, grey, amber
 * while scheduled, blue once published; `label` names it in its tooltip and to screen readers.
 */
export function RowStatus({ status, label }: { status: keyof typeof STATUS_ICONS; label: string }) {
	const Icon = STATUS_ICONS[status];
	return (
		<Tooltip content={label}>
			<span
				data-status={status}
				className="flex shrink-0 text-mute data-[status=published]:text-link data-[status=scheduled]:text-warning"
			>
				<Icon className="size-4" aria-label={label} />
			</span>
		</Tooltip>
	);
}

/**
 * A row's text: its name, then what it says about it in grey, taking the room the row's end
 * leaves, so the grey runs on until it is cut with an ellipsis.
 *   <RowText name={<span>APP_URL</span>}>https://xhire.net · Web's public address</RowText>
 */
export function RowText({ name, children }: { name: ReactNode; children: ReactNode }) {
	return (
		<span className="flex min-w-0 flex-1 items-center gap-2.5">
			{name}
			<span dir="auto" className="min-w-0 flex-1 truncate text-body-sm text-mute">
				{children}
			</span>
		</span>
	);
}

/**
 * A row's actions, small icon buttons that show while the row is hovered or one of them has the
 * focus, as Linear's do.
 */
export function RowActions({ children }: { children: ReactNode }) {
	return (
		<span className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
			{children}
		</span>
	);
}

/**
 * The day a row's item is from, at its end: short, in Western digits, lined up in a column; the
 * whole date on hover. With `time`, the hour and minute too, in a wider column.
 *   1761300000000 → "24 Oct";  with time → "24 Oct, 13:37"
 */
export function RowDate({ at, time = false }: { at: number; time?: boolean }) {
	const format = useFormatter();
	const short = format.dateTime(at, {
		day: "numeric",
		month: "short",
		...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
		numberingSystem: "latn",
	});
	return (
		<time
			dateTime={new Date(at).toISOString()}
			title={format.dateTime(at, {
				dateStyle: "full",
				timeStyle: "short",
				numberingSystem: "latn",
			})}
			data-time={time}
			className="w-14 shrink-0 text-end text-body-sm text-mute tabular-nums data-[time=true]:w-28"
		>
			{short}
		</time>
	);
}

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
