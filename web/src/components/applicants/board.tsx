"use client";

/**
 * A job's applicants as a board, as Linear's: a column per stage, the earliest at the start, its
 * icon (the candidate's applications' too, common/stage.tsx), name and count over a card per
 * applicant, each opening their application. Each column scrolls on its own and reads its next
 * page as its end scrolls into view; the page itself never scrolls, and the board scrolls sideways
 * once its columns overflow it. A stage no one is at is listed under "Hidden columns" at the
 * board's end, or with `empty` stays a column saying so. No card is dragged: the engine moves
 * applicants between stages.
 *
 *   ⌕ Candidate analysis  4    ▶ Screening interview  6    Hidden columns
 *   ┌──────────────────────┐   ┌──────────────────────┐    ✓ Assessment          0
 *   │ ◉ Khaled Said        │   │ ◉ Waleed Ezzat       │    </> Technical interview 0
 *   │ ◐ Analysing          │   │ ◐ Inviting           │
 *   │ New Cairo, 6 yrs     │   │ New Cairo, 4 yrs     │
 *   │ Applied 4 Nov        │   │ Applied 30 Oct       │
 *   └──────────────────────┘   └──────────────────────┘
 */

import { type JobId, route, STAGES, type Stage } from "@xhire/common";
import type { ApplicantState, Page } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Avatar } from "@/components/applicants/avatar";
import { EmptyStage } from "@/components/applicants/empty";
import type { ApplicantRow, Scope } from "@/components/applicants/list";
import {
	AVATAR_SIZE,
	Name,
	type Shown,
	StateMark,
	useDetails,
} from "@/components/applicants/properties";
import { useAmount } from "@/components/applications/salary";
import { MoreRows } from "@/components/common/more";
import { Skeleton, varied } from "@/components/common/skeleton";
import { StageIcon } from "@/components/common/stage";
import { type Pages, usePages } from "@/hooks/pages";
import { pageApplicants } from "@/server/applicants";

/**
 * The board's look: the rest of the page under the tabs, which the page sizes to the panel while
 * it holds a board (`data-board`, page.tsx), so only the columns scroll down and only the board
 * scrolls sideways; its columns 12px apart from 24px in, as the list's lines start.
 */
const BOARD = "flex min-h-0 flex-1 gap-3 overflow-x-auto px-6 pt-2 pb-4";

/**
 * The stages' columns, the earliest first, each from its `first` page; those no one is at listed
 * apart at the end, or with `empty` columns too. `reading` names the board's reading, so each
 * column starts over when the order or the search changes.
 */
export function Board({
	scope,
	counts,
	stages,
	reading,
	empty,
	properties,
}: Shown & {
	scope: Scope;
	counts: Record<Stage, number>;
	stages: Record<Stage, Page<ApplicantRow>>;
	reading: string;
	empty: boolean;
}) {
	/** The stages drawn as columns: every one with `empty`, else those someone is at. */
	const columns = STAGES.filter((stage) => empty || counts[stage] > 0);

	/** The rest, listed under Hidden columns. */
	const hidden = STAGES.filter((stage) => !columns.includes(stage));

	return (
		<div data-board className={BOARD}>
			{columns.map((stage) => (
				<Column
					key={`${stage} ${reading}`}
					scope={scope}
					stage={stage}
					count={counts[stage]}
					first={stages[stage]}
					properties={properties}
				/>
			))}
			<HiddenColumns stages={hidden} />
		</div>
	);
}

/** A stage's column: its head, then its cards, its `first` page then each next one. */
function Column({
	scope,
	stage,
	count,
	first,
	properties,
}: Shown & { scope: Scope; stage: Stage; count: number; first: Page<ApplicantRow> }) {
	const t = useTranslations("billing.stages");
	const amount = useAmount();
	const pages = usePages({ load: (after) => pageApplicants({ ...scope, stage, after }), first });
	return (
		<section className="flex w-68 shrink-0 flex-col">
			<h3 className="flex h-8 shrink-0 items-center gap-2 px-0.5">
				<StageIcon stage={stage} />
				<span className="truncate text-ui-label leading-5 text-ink">{t(stage)}</span>
				<span className="text-body-sm text-mute tabular-nums">{amount(count)}</span>
			</h3>
			<ColumnBody
				stage={stage}
				count={count}
				jobId={scope.jobId}
				pages={pages}
				properties={properties}
			/>
		</section>
	);
}

/** Placeholder cards for the next page, as it scrolls into view. */
const MORE_CARDS = ["one", "two"];

/**
 * A column's cards, scrolling on their own, inset a pixel so their edges stay whole; or its
 * picture saying no one reached the stage yet, under the column's header. It is positioned
 * (relative) so that the next page's sr-only text is placed and clipped in it: otherwise that text
 * is placed on the panel, as deep as the column's cards run, and stretches the page's scroll.
 */
function ColumnBody({
	stage,
	count,
	jobId,
	pages,
	properties,
}: Shown & { stage: Stage; count: number; jobId: JobId; pages: Pages<ApplicantRow> }) {
	if (count === 0) return <EmptyStage stage={stage} />;
	return (
		<div className="relative flex min-h-0 flex-col gap-1.5 overflow-y-auto p-px">
			<ul className="flex flex-col gap-1.5">
				{pages.items.map((row) => (
					<Card key={row.id} jobId={jobId} row={row} properties={properties} />
				))}
			</ul>
			<MoreRows pages={pages}>
				<CardsSkeleton cards={MORE_CARDS} />
			</MoreRows>
		</div>
	);
}

/**
 * A card's surface, as DESIGN.md's (§2 "raised"): a step off the panel, edged by a 0.5px ring,
 * with a card's 8px corners.
 */
const CARD = "flex flex-col gap-1 rounded-[8px] bg-card px-2.5 py-2 shadow-card";

/**
 * An applicant's card, opening their application: their photo and name, then their state, place
 * and years, and the day they applied, each while the display shows it.
 */
function Card({ jobId, row, properties }: Shown & { jobId: JobId; row: ApplicantRow }) {
	const details = useDetails(row, properties);
	return (
		<li>
			<Link
				href={route("rApplicant", { id: jobId, applicationId: row.id })}
				data-track="open-applicant"
				className={cx(
					CARD,
					"transition-shadow hover:shadow-select-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link",
				)}
			>
				<span className="flex items-center gap-2">
					<Avatar person={row.person} size={AVATAR_SIZE} />
					<Name person={row.person} className="min-w-0 flex-1 text-ui-label leading-5" />
				</span>
				<State state={row.progress.state} show={properties.includes("state")} />
				<CardLine text={details} />
				<Applied at={row.createdAt} show={properties.includes("applied")} />
			</Link>
		</li>
	);
}

/** Where the applicant stands while shown: its mark, then its word. */
function State({ state, show }: { state: ApplicantState; show: boolean }) {
	const t = useTranslations("applicants.states");
	if (!show) return null;
	return (
		<span className="flex items-center gap-1.5 text-body-sm text-body">
			<StateMark state={state} />
			<span className="truncate">{t(state)}</span>
		</span>
	);
}

/** One of the card's lines, in grey, cut to its width; nothing without text. */
function CardLine({ text }: { text: string | null }) {
	if (text === null) return null;
	return <span className="truncate text-body-sm text-mute">{text}</span>;
}

/** The day the applicant applied while shown: "Applied 24 Oct". */
function Applied({ at, show }: { at: number; show: boolean }) {
	const t = useTranslations("applicants");
	const format = useFormatter();
	if (!show) return null;
	const date = format.dateTime(at, { day: "numeric", month: "short", numberingSystem: "latn" });
	return <CardLine text={t("applied", { date })} />;
}

/** The stages no one is at, under their heading, each with its 0; nothing when there are none. */
function HiddenColumns({ stages }: { stages: Stage[] }) {
	const t = useTranslations("applicants");
	if (stages.length === 0) return null;
	return (
		<section className="w-48 shrink-0">
			<h3 className="flex h-8 items-center px-0.5 text-ui-label text-mute">{t("hidden")}</h3>
			<ul>
				{stages.map((stage) => (
					<HiddenColumn key={stage} stage={stage} />
				))}
			</ul>
		</section>
	);
}

/** A stage no one is at, as a line: its icon, its name, and its 0. */
function HiddenColumn({ stage }: { stage: Stage }) {
	const t = useTranslations("billing.stages");
	return (
		<li className="flex h-7 items-center gap-2 px-0.5 text-body-sm whitespace-nowrap text-body">
			<StageIcon stage={stage} />
			<span className="truncate">{t(stage)}</span>
			<span className="ms-auto text-faint tabular-nums">0</span>
		</li>
	);
}

/** Placeholder columns, each with keys for its cards, which have no ids of their own. */
const SKELETON_COLUMNS = [
	{ id: "first", cards: ["one", "two", "three"] },
	{ id: "second", cards: ["one", "two"] },
	{ id: "third", cards: ["one"] },
];

/**
 * The board while it loads, as it draws: columns of a head over cards. Screen readers hear that
 * the applicants are loading.
 */
export function BoardSkeleton() {
	const t = useTranslations("applicants");
	return (
		<div role="status" data-board className={BOARD}>
			<span className="sr-only">{t("loading")}</span>
			{SKELETON_COLUMNS.map((column) => (
				<ColumnSkeleton key={column.id} cards={column.cards} />
			))}
		</div>
	);
}

/** A column while it loads: its mark and name, over a placeholder card per key of `cards`. */
function ColumnSkeleton({ cards }: { cards: readonly string[] }) {
	return (
		<div className="flex w-68 shrink-0 flex-col">
			<div className="flex h-8 items-center gap-2 px-0.5">
				<Skeleton className="size-3.5 shrink-0 rounded-full" />
				<Skeleton className="h-3.5 w-28" />
			</div>
			<CardsSkeleton cards={cards} />
		</div>
	);
}

/** Placeholder cards, one per key of `cards`. */
function CardsSkeleton({ cards }: { cards: readonly string[] }) {
	return (
		<div className="flex flex-col gap-1.5 p-px">
			{cards.map((key, index) => (
				<CardSkeleton key={key} index={index} />
			))}
		</div>
	);
}

/**
 * The card at `index` while it loads: a photo and name over three lines, the name and place as
 * wide as the card's place makes them (varied), so the cards are as uneven as their text.
 */
function CardSkeleton({ index }: { index: number }) {
	return (
		<div className={cx(CARD, "gap-2")}>
			<span className="flex items-center gap-2">
				<Skeleton className="size-4.5 shrink-0 rounded-full" />
				<Skeleton className="h-3.5" width={varied(index, { min: 6, max: 10, unit: "rem" })} />
			</span>
			<Skeleton className="h-3 w-20" />
			<Skeleton className="h-3" width={varied(index + 1, { min: 7, max: 11, unit: "rem" })} />
			<Skeleton className="h-3 w-24" />
		</div>
	);
}
