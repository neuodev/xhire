import { Collapsible } from "@base-ui/react/collapsible";
import { cva, cx, type VariantProps } from "class-variance-authority";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { MouseEvent, ReactNode } from "react";

import { Button, ButtonLink } from "@/components/common/button";
import { Skeleton, varied } from "@/components/common/skeleton";
import { PUBLICATION, StatusIcon } from "@/components/common/status";
import { Tooltip } from "@/components/common/tooltip";

/**
 * A list view, as Linear lays one out across its panel, under the navbar: a bar of chips that
 * filter it, each with how many it holds, then one dense row per item, edge to edge.
 *
 *   (All 12) (Drafts 3) (Scheduled 1) (Published 8)
 *   ○  How we hire in a week   /blog/hiring          EN AR   11 Oct
 *   ●  Hiring in Egypt          /blog/egypt                   9 Oct
 */

/**
 * Linear's group header's fill (DESIGN.md §2): "group", a shade lighter at the row's start
 * (group-start) fading into it across the row, from the right in Arabic, the left in English.
 */
const GROUP = "bg-group bg-linear-to-r from-group-start to-group rtl:bg-linear-to-l";

/**
 * The bar of chips over the list, with no rule under it, as Linear's tabs over an issue list: what is
 * under them starts 8px below the chips, 4px of the bar's and the 4px over a list's rows (ListRows).
 */
export function ListBar({ children }: { children: ReactNode }) {
	return <nav className="flex flex-wrap items-center gap-1 px-6 pt-2.5 pb-1">{children}</nav>;
}

/** A chip of the bar's props. */
type ChipLinkProps = {
	/** The list it filters to. */
	href: string;
	/** What it filters to: "Drafts". */
	label: string;
	/**
	 * How many it holds, in Western digits, on the chip after its label: "3". A list that does not
	 * count them (the vault's environments) leaves it out.
	 */
	count?: string;
	/** Fills it, as the chip of the list shown. */
	active: boolean;
	/** Its analytics id, as `data-track`. */
	track: string;
	/** Run on a click, for a list that leads there itself (the vault's, in a transition). */
	onClick?(event: MouseEvent<HTMLAnchorElement>): void;
};

/**
 * A chip of the bar, as Linear's view tab (common/tabs.ts, TAB's fills): a link to the list
 * filtered, its label and how many it holds when it is told, filled (bg-tab), ghost-hover while
 * hovered, and the current one's own fill (tab-active) while it is the one shown.
 *   <ChipLink href="/admin/blog?status=draft" label="Drafts" count="3" active={false} track="…" />
 *   <ChipLink href="/admin/vault?env=local" label="Local" active track="…" />
 */
export function ChipLink({ href, label, count, active, track, onClick }: ChipLinkProps) {
	/** The chip of the list shown is the current page's. */
	const current = active ? "page" : undefined;
	return (
		<Link
			href={href}
			data-track={track}
			aria-current={current}
			onClick={onClick}
			className="flex h-7 items-center gap-1.5 rounded-pill bg-tab px-2.5 text-button-md text-body transition-colors duration-150 hover:bg-ghost-hover hover:text-ink aria-[current=page]:bg-tab-active aria-[current=page]:text-ink"
		>
			{label}
			<ChipCount count={count} />
		</Link>
	);
}

/** How many a chip holds, in grey after its label; nothing when it is not told. */
function ChipCount({ count }: { count: string | undefined }) {
	if (count === undefined) return null;
	return <span className="text-mute tabular-nums">{count}</span>;
}

/**
 * The list's group row, which stays under the navbar as the list scrolls: how many it holds, then
 * what they are or in what order, in grey. Drawn as Linear's group header (DESIGN.md §2, §7): 36px,
 * filled with "group", a shade lighter at its start fading in (GROUP), its count 13px in weight 500.
 *   <ListHeader count="12 posts" detail="The last changed first." />
 */
export function ListHeader({ count, detail }: { count: string; detail: ReactNode }) {
	return (
		<div className={cx("sticky top-11 z-5 flex h-9 items-center gap-3 px-6", GROUP)}>
			<span className="shrink-0 text-ui-label text-ink">{count}</span>
			<span className="truncate text-body-sm text-mute">{detail}</span>
		</div>
	);
}

/**
 * What a list holds and in what order, in the navbar over it: a line of 12px grey at the navbar's end,
 * its detail cut with an ellipsis past 576px, as a list's can be a sentence.
 *   <ListSummary count="8 companies" detail="The newest first." /> → 8 companies · The newest first.
 */
export function ListSummary({ count, detail }: { count: string; detail: string }) {
	return (
		<span className="flex max-w-xl items-center gap-1.5 whitespace-nowrap text-body-sm text-mute tabular-nums">
			<span className="shrink-0">{count}</span>
			<span aria-hidden>·</span>
			<span className="truncate">{detail}</span>
		</span>
	);
}

/**
 * A group header's block (DESIGN.md §7: 36px, 8px corners), inset 8px from the panel's edges as the
 * rows are (ListRows), so its text lines up with theirs: 8px of inset and 16px of its own,
 * 8 + 16 = 24px. Filled as the list's group row is (GROUP).
 */
const GROUP_BLOCK = cx("flex h-9 items-center gap-2 rounded-[8px] px-4", GROUP);

/**
 * Where a group's header sticks as the list scrolls, on the panel's fill so the rows pass under it:
 * under the 44px navbar (top-11), or under it and a 44px toolbar pinned beneath it, as a job's tabs
 * are: 44 + 44 = 88px (top-22).
 */
const groupSticks = cva("sticky z-5 bg-panel px-2 pt-1", {
	variants: { below: { navbar: "top-11", toolbar: "top-22" } },
	defaultVariants: { below: "navbar" },
});

/**
 * A group's header in a list grouped as Linear groups issues by status: the group's icon, its name,
 * then how many it holds in grey, in its block (GROUP_BLOCK), kept under the navbar, or the toolbar
 * under it (`below`), as the list scrolls, each group's taking the place of the one before as the
 * list passes it. With `fold`, inside a Collapsible, its block is the button folding the group.
 *   <GroupHeader icon={<StageIcon stage="technical" />} title="Technical interview" count="2" />
 *   <GroupHeader icon={…} title="Screening interview" count="3" below="toolbar" fold={{ track: "…" }} />
 */
export function GroupHeader({
	icon,
	title,
	count,
	below,
	fold,
}: {
	icon: ReactNode;
	title: string;
	count?: string;
	fold?: Fold;
} & VariantProps<typeof groupSticks>) {
	return (
		<div className={groupSticks({ below })}>
			<h2>
				<GroupBlock fold={fold}>
					{icon}
					<span className="text-ui-label text-ink">{title}</span>
					<GroupCount count={count} />
				</GroupBlock>
			</h2>
		</div>
	);
}

/** How many a group holds, in grey; nothing for a group whose rows say it. */
function GroupCount({ count }: { count: string | undefined }) {
	if (count === undefined) return null;
	return <span className="text-body-sm text-mute tabular-nums">{count}</span>;
}

/** How a group's header folds it: its button's analytics id. */
type Fold = { track: string };

/**
 * A group header's block: the button folding its group, its caret after the count turned while
 * folded (from the right in Arabic), or else just the block.
 */
function GroupBlock({ fold, children }: { fold: Fold | undefined; children: ReactNode }) {
	if (fold === undefined) return <div className={GROUP_BLOCK}>{children}</div>;
	return (
		<Collapsible.Trigger
			data-track={fold.track}
			className={cx(
				GROUP_BLOCK,
				"group w-full cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link",
			)}
		>
			{children}
			<ChevronDown
				aria-hidden
				className="size-3 text-mute transition duration-150 group-not-data-panel-open:-rotate-90 rtl:group-not-data-panel-open:rotate-90"
			/>
		</Collapsible.Trigger>
	);
}

/**
 * The rows, as Linear lists issues: no lines between them, inset 8px from the panel's edges (4px
 * above and below) so a row's rounded fill stands clear of them.
 */
export function ListRows({ children }: { children: ReactNode }) {
	return <ul className="flex flex-col px-2 py-1">{children}</ul>;
}

/** One raised surface (DESIGN.md §7, Settings card), its corners clipping what fills it. */
export const CARD = "overflow-hidden rounded-[10px] bg-card shadow-card";

/** A row in a card: at least 40px high, growing with a question that wraps. */
export const CARD_ROW = "group flex min-h-10 items-center gap-3 px-4 py-2.5";

/**
 * A row's line: its parts in a row, 36px high as Linear's issue rows, lit on hover in a block with
 * 8px corners (DESIGN.md §7, Issue row). What sits in it fits: 24px labels, a 28px icon button.
 * Its content starts 24px from the panel's edge, in line with the chips' bar and the group row
 * over it: the list's 8px inset and its own 16px, 8 + 16 = 24px. Hovered, it fills with Linear's
 * row hover (row-hover). `muted` dims one that no longer counts (a revoked token).
 *   rowVariants() → a row;  rowVariants({ muted: true }) → a dimmed one
 */
export const rowVariants = cva(
	"group flex h-9 items-center gap-3 rounded-[8px] px-4 transition-colors duration-150 hover:bg-row-hover",
	{
		variants: { muted: { true: "opacity-60", false: "" } },
		defaultVariants: { muted: false },
	},
);

/**
 * Where a row's item stands (a post, an assessment), as Linear marks an issue's at the row's
 * start (common/status.tsx): a dashed grey ring for a draft, a half-filled amber one while
 * scheduled, an indigo check once published. `label` names it in its tooltip and to screen
 * readers.
 */
export function RowStatus({ status, label }: { status: keyof typeof PUBLICATION; label: string }) {
	return (
		<Tooltip content={label}>
			<span className="flex shrink-0">
				<StatusIcon status={PUBLICATION[status]} label={label} />
			</span>
		</Tooltip>
	);
}

/**
 * A row's title, as an issue row's (DESIGN.md §7): 13px in weight 500, at most 45% of the row, cut
 * with an ellipsis, read in its own direction.
 *   <RowName>Ghait Foundation</RowName>
 */
export function RowName({ children }: { children: ReactNode }) {
	return (
		<span dir="auto" className="max-w-[45%] shrink-0 truncate text-ui-label text-ink">
			<bdi>{children}</bdi>
		</span>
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
 * A row's text in columns, for rows read down a group: its name in a 192px column, so the grey
 * after it starts at the same place on every row. Each part sits at the page's start, set in its
 * own language's direction (dir), so Latin text in an Arabic row is cut at its end.
 *   ▲ Gap        No role listed, Apr 2021 to Jan 2022
 *   ▲ No photo   No profile photo
 */
export function RowColumns({ name, children }: { name: ReactNode; children: ReactNode }) {
	return (
		<>
			<span className="flex w-48 shrink-0 text-body-md text-ink">
				<span dir="auto" className="min-w-0 truncate">
					{name}
				</span>
			</span>
			<span className="flex min-w-0 flex-1 text-body-sm text-mute">
				<span dir="auto" className="min-w-0 truncate">
					{children}
				</span>
			</span>
		</>
	);
}

/**
 * A row that opens in place: its caret turned while closed (from the right in Arabic), its text
 * (RowColumns), what sits at its end, and under it, in line with its name, what it opens.
 *   <FoldRow track="…" name={<span>queue-kit</span>} details="Library" end="412 commits">…</FoldRow>
 */
export function FoldRow({
	track,
	name,
	details,
	end,
	children,
}: {
	track: string;
	name: ReactNode;
	details: ReactNode;
	end: ReactNode;
	children: ReactNode;
}) {
	return (
		<FoldLine
			track={track}
			line={
				<>
					<FoldCaret />
					<RowColumns name={name}>{details}</RowColumns>
					{end}
				</>
			}
		>
			{children}
		</FoldLine>
	);
}

/**
 * A row's caret, turned while it is closed, by its own row's direction rather than the page's: an
 * English row on an Arabic page turns as it does on an English one.
 */
export function FoldCaret() {
	return (
		<ChevronDown
			aria-hidden
			className="size-3.5 shrink-0 text-faint transition duration-150 group-not-data-panel-open:-rotate-90 rtl:not-in-[[dir=ltr]]:group-not-data-panel-open:rotate-90"
		/>
	);
}

/** A row that opens: a list's, or a card's (CARD_ROW), lit on hover to the card's edges. */
const foldLine = cva("w-full cursor-pointer text-start", {
	variants: {
		place: {
			list: rowVariants(),
			card: `${CARD_ROW} transition-colors duration-150 hover:bg-row-hover`,
		},
	},
	defaultVariants: { place: "list" },
});

/** What a row opens: a list's inset under its name; a card's edge to edge, each part its own. */
const foldPanel = cva("text-body-md text-body", {
	variants: { place: { list: "flex flex-col gap-2 ps-10.5 pe-4 pt-0.5 pb-3", card: "" } },
	defaultVariants: { place: "list" },
});

/**
 * A row that opens in place, whatever its line holds, its caret (FoldCaret) among it: `line`, and
 * under it what it opens.
 *   <FoldLine track="…" line={<Question />}>…</FoldLine>
 */
export function FoldLine({
	track,
	line,
	place,
	children,
}: {
	track: string;
	line: ReactNode;
	children: ReactNode;
} & VariantProps<typeof foldLine>) {
	return (
		<Collapsible.Root render={<li />}>
			<Collapsible.Trigger data-track={track} className={foldLine({ place })}>
				{line}
			</Collapsible.Trigger>
			<Collapsible.Panel className={foldPanel({ place })}>{children}</Collapsible.Panel>
		</Collapsible.Root>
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
 * whole date on hover. With `time`, the hour and minute too, in a wider column; with `fit`, no
 * column, for a date beside text.
 *   1761300000000 → "24 Oct";  with time → "24 Oct, 13:37"
 */
export function RowDate({
	at,
	time = false,
	fit = false,
}: {
	at: number;
	time?: boolean;
	fit?: boolean;
}) {
	const format = useFormatter();

	/** The day shown: "24 Oct", or "24 Oct, 13:37" with its time. */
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
			data-fit={fit}
			className="w-14 shrink-0 text-end text-body-sm text-mute tabular-nums data-[fit=true]:w-auto data-[time=true]:w-28"
		>
			{short}
		</time>
	);
}

/**
 * The parts a list's row is made of, each drawn as its row draws it, in the row's order:
 *   icon        a 16px icon, or a dot
 *   status      a status's 14px mark
 *   avatar      a person's 18px photo
 *   number      a question's number, in its 40px column
 *   name        the row's title
 *   details     its line of grey, taking the room left
 *   place       a short line of grey, the room left empty after it
 *   state       where it stands, in its 96px column
 *   skills      three skills' labels, from md up
 *   salary      the salary asked for, from sm up
 *   amount      an amount of money
 *   difficulty  a question's difficulty column
 *   who         who did it: an avatar
 *   date        a day, short
 *   time        a day and its time
 */
type RowPart =
	| "icon"
	| "status"
	| "avatar"
	| "number"
	| "name"
	| "details"
	| "place"
	| "state"
	| "skills"
	| "salary"
	| "amount"
	| "difficulty"
	| "who"
	| "date"
	| "time";

/**
 * Each part's skeleton in the row at `index`; `details` takes the room left, so the parts after it
 * sit at the end. What is text (a name, a line, a salary, skills) is as wide as the row's place
 * makes it (varied), so the rows are as uneven as the text they stand for; what is fixed (an icon,
 * a date) is the same in every row.
 */
const ROW_PARTS: Record<RowPart, (props: { index: number }) => ReactNode> = {
	icon: () => <Skeleton className="size-4 shrink-0 rounded-full" />,
	status: () => <Skeleton className="size-3.5 shrink-0 rounded-full" />,
	avatar: () => <Skeleton className="size-4.5 shrink-0 rounded-full" />,
	number: () => (
		<span className="w-10 shrink-0">
			<Skeleton className="h-3 w-6" />
		</span>
	),
	name: ({ index }) => (
		<Skeleton className="h-3.5 shrink-0" width={varied(index, { min: 7, max: 13, unit: "rem" })} />
	),
	details: ({ index }) => (
		<span className="me-auto flex min-w-0 flex-1">
			<Skeleton className="h-3" width={varied(index + 2, { min: 35, max: 85, unit: "%" })} />
		</span>
	),
	place: ({ index }) => (
		<span className="me-auto flex min-w-0 flex-1">
			<Skeleton className="h-3" width={varied(index + 2, { min: 7, max: 11, unit: "rem" })} />
		</span>
	),
	state: ({ index }) => (
		<span className="w-24 shrink-0">
			<Skeleton className="h-3" width={varied(index, { min: 3, max: 5, unit: "rem" })} />
		</span>
	),
	skills: ({ index }) => (
		<span className="hidden shrink-0 items-center gap-1 md:flex">
			<Skeleton className="h-5" width={varied(index, { min: 3, max: 5, unit: "rem" })} />
			<Skeleton className="h-5" width={varied(index + 1, { min: 3, max: 5, unit: "rem" })} />
			<Skeleton className="h-5" width={varied(index + 2, { min: 3, max: 5, unit: "rem" })} />
		</span>
	),
	salary: ({ index }) => (
		<span className="hidden shrink-0 sm:block">
			<Skeleton className="h-3" width={varied(index, { min: 5, max: 7, unit: "rem" })} />
		</span>
	),
	amount: ({ index }) => (
		<Skeleton className="h-3 shrink-0" width={varied(index, { min: 2.5, max: 5, unit: "rem" })} />
	),
	difficulty: () => <Skeleton className="h-3 w-20 shrink-0" />,
	who: () => <Skeleton className="size-4.5 shrink-0 rounded-full" />,
	date: () => <Skeleton className="h-3 w-12 shrink-0" />,
	time: () => <Skeleton className="h-3 w-28 shrink-0" />,
};

/** A row's parts when its list names none: an icon, its name and line, its date at the end. */
const DEFAULT_ROW: readonly RowPart[] = ["icon", "name", "details", "date"];

/**
 * A list in its shape while it loads: its chips' bar when it has one (a key per chip), with a
 * select per key of `filters` at its end; its group row unless it has none (`header`, false for
 * the jobs, which page in and so count nothing); a placeholder row per key of `rows`, made of the
 * row's parts (`row`, its icon, name, line and date by default); then its paging, when it always
 * has some (`paging`). `label` says it loads, to screen readers only.
 *   <ListSkeleton chips={["all", "draft"]} rows={["one", "two"]} label="Loading the posts" />
 *   <ListSkeleton header={false} row={["name", "details", "date"]} rows={["one"]} label="…" />
 */
export function ListSkeleton({
	chips,
	filters = [],
	header = true,
	row = DEFAULT_ROW,
	rows,
	paging = false,
	label,
}: {
	chips?: string[];
	filters?: string[];
	header?: boolean;
	row?: readonly RowPart[];
	rows: string[];
	paging?: boolean;
	label: string;
}) {
	return (
		<section role="status" className="flex flex-col">
			<span className="sr-only">{label}</span>
			<ChipsSkeleton chips={chips} filters={filters} />
			<HeaderSkeleton show={header} />
			<RowsSkeleton row={row} rows={rows} />
			<PagingSkeleton show={paging} />
		</section>
	);
}

/**
 * A group of a list while it loads, in its header's block (GroupHeader): its icon, its name and how
 * many it holds, then its rows.
 */
export function ListGroupSkeleton({
	row,
	rows,
}: {
	row: readonly RowPart[];
	rows: readonly string[];
}) {
	return (
		<section className="flex flex-col">
			<div className="px-2 pt-1">
				<div className={GROUP_BLOCK}>
					<Skeleton className="size-3.5 shrink-0 rounded-full" />
					<Skeleton className="h-3.5 w-32" />
					<Skeleton className="h-3 w-4" />
				</div>
			</div>
			<RowsSkeleton row={row} rows={rows} />
		</section>
	);
}

/**
 * A list's rows while they load, each of the parts `row` names; `rows` are their keys, as they
 * have no ids of their own.
 *   <RowsSkeleton row={["status", "name", "date"]} rows={["one", "two"]} />
 */
export function RowsSkeleton({ row, rows }: { row: readonly RowPart[]; rows: readonly string[] }) {
	return (
		<ListRows>
			{rows.map((key, index) => (
				<RowSkeleton key={key} parts={row} index={index} />
			))}
		</ListRows>
	);
}

/** The paging under the rows while they load: the page's place between its two arrows. */
function PagingSkeleton({ show }: { show: boolean }) {
	if (!show) return null;
	return (
		<div className="flex items-center justify-center gap-2 border-t border-hairline px-6 py-3">
			<Skeleton className="size-7 rounded-full" />
			<Skeleton className="h-3 w-20" />
			<Skeleton className="size-7 rounded-full" />
		</div>
	);
}

/** The group row while it loads: its count and its line of grey; none for a list without one. */
function HeaderSkeleton({ show }: { show: boolean }) {
	if (!show) return null;
	return (
		<div className={cx("flex h-9 items-center gap-3 px-6", GROUP)}>
			<Skeleton className="h-3.5 w-16" />
			<Skeleton className="h-3 w-48" />
		</div>
	);
}

/**
 * The bar of chips while it loads, then its selects at the end (a list's filters, 30px high as a
 * select is); none for a list without one.
 */
function ChipsSkeleton({ chips, filters }: { chips: string[] | undefined; filters: string[] }) {
	if (chips === undefined) return null;
	return (
		<ListBar>
			{chips.map((chip, index) => (
				<Skeleton
					key={chip}
					className="h-7 rounded-pill"
					width={varied(index, { min: 3.5, max: 6, unit: "rem" })}
				/>
			))}
			<span className="ms-auto flex items-center gap-2">
				{filters.map((filter) => (
					<Skeleton key={filter} className="h-7.5 w-36 rounded-[8px]" />
				))}
			</span>
		</ListBar>
	);
}

/** The row at `index` while it loads: each of its parts, in order (ROW_PARTS). */
function RowSkeleton({ parts, index }: { parts: readonly RowPart[]; index: number }) {
	return (
		<li className="flex h-9 items-center gap-3 px-4">
			{parts.map((part) => (
				<RowPartSkeleton key={part} part={part} index={index} />
			))}
		</li>
	);
}

/** One part of the row at `index` while it loads. */
function RowPartSkeleton({ part, index }: { part: RowPart; index: number }) {
	const Part = ROW_PARTS[part];
	return <Part index={index} />;
}

/** What a list says while it holds nothing: a line, centred, in grey. */
export function ListNone({ text }: { text: string }) {
	return <p className="px-6 py-14 text-center text-body-md text-mute">{text}</p>;
}

/** The paging under a list's rows' props. */
type ListPagingProps = {
	/** The page shown, from 1. */
	page: number;
	/** How many pages the list has. */
	pages: number;
	/** A page's address: 2 → "/admin?page=2". */
	href(page: number): string;
	/** Its links' analytics id, as `data-track`. */
	track: string;
};

/**
 * The way to the pages around this one, under a list's rows: which page this is, between links to
 * the page before and after, dimmed where there is none; nothing while the list fits on one page.
 *   page 1 of 76 → ‹ (dimmed)  Page 1 of 76  ›
 */
export function ListPaging({ page, pages, href, track }: ListPagingProps) {
	const t = useTranslations("paging");
	const format = useFormatter();

	/** A page number in Western digits: 1200 → "1,200". */
	const shown = (value: number) => format.number(value, { numberingSystem: "latn" });
	if (pages === 1) return null;
	return (
		<nav
			aria-label={t("label")}
			className="flex items-center justify-center gap-2 border-t border-hairline px-6 py-3"
		>
			<PageLink to={page - 1} pages={pages} href={href} track={track} label={t("previous")}>
				<ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden />
			</PageLink>
			<span className="text-body-sm text-mute tabular-nums">
				{t("page", { page: shown(page), pages: shown(pages) })}
			</span>
			<PageLink to={page + 1} pages={pages} href={href} track={track} label={t("next")}>
				<ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
			</PageLink>
		</nav>
	);
}

/** A link to page `to`, its icon named by `label` in a tooltip; dimmed when there is no such page. */
function PageLink({
	to,
	pages,
	href,
	track,
	label,
	children,
}: Omit<ListPagingProps, "page"> & { to: number; label: string; children: ReactNode }) {
	if (to < 1 || to > pages)
		return (
			<Button variant="ghost" size="icon" disabled aria-label={label}>
				{children}
			</Button>
		);
	return (
		<Tooltip content={label}>
			<ButtonLink href={href(to)} track={track} variant="ghost" size="icon" aria-label={label}>
				{children}
			</ButtonLink>
		</Tooltip>
	);
}
