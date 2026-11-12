/**
 * The parts of a board, as Linear's, shared by a job's applicants (applicants/board.tsx) and a
 * candidate's applications (applications/board.tsx): a filled lane per stage, its cards, and, on
 * the applicants' board when asked, the stages holding no one listed after the last lane. Lanes
 * run the board's height; a narrow screen scrolls them sideways.
 *
 *   ⌕ Candidate analysis 1   ▶ Screening interview 1   ⌄ Hidden columns
 *   ┌────────────────────┐   ┌────────────────────┐    ✓ Assessment          0
 *   │ ◑ Omar Hassan    ◉ │   │ ● Staff Engineer   │    </> Technical interview 0
 *   │   Maadi, 6 yrs     │   │   Lead, Remote     │
 *   │   Under analysis   │   │   Finished 2 Nov   │
 *   └────────────────────┘   └────────────────────┘
 */

import type { Stage } from "@xhire/common";
import { cx } from "class-variance-authority";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { useAmount } from "@/components/applications/salary";
import { Skeleton, varied } from "@/components/common/skeleton";
import { StageIcon } from "@/components/common/stage";

/** The board's classes, for its parts and their skeletons alike. */
export const board = {
	/** The row of lanes. */
	frame: "flex min-h-0 flex-1 gap-2 overflow-x-auto p-2",
	/** A lane: the group fill at half strength, between the panel and its cards. */
	lane: "flex w-[22rem] shrink-0 flex-col rounded-[10px] bg-group/50",
	/** A lane's header, 44px as Linear's. */
	header: "flex h-11 shrink-0 items-center gap-2 px-3.5",
	/** A lane's cards. */
	cards: "flex flex-col gap-2 px-2 pb-2",
	/** A card: raised, with a hairline ring and 8px corners (DESIGN.md §7). */
	card: "relative flex flex-col gap-1 rounded-[8px] bg-card p-3 shadow-card",
	/** A card that opens something: its ring strengthens on hover. */
	hover: "transition-shadow duration-150 hover:shadow-select-hover",
	/** A card's first line: its status icon, then its title. */
	title: "flex min-w-0 items-center gap-2",
	/** A card's other lines, under its title: a 14px icon + an 8px gap = 22px in. */
	lines: "flex min-w-0 flex-col gap-1 ps-5.5",
};

/** A stage's lane: its icon, its name and how many it holds, over its cards. */
export function Lane({
	stage,
	count,
	children,
}: {
	stage: Stage;
	count: number;
	children: ReactNode;
}) {
	const t = useTranslations("billing.stages");
	const amount = useAmount();
	return (
		<section className={board.lane}>
			<h2 className={board.header}>
				<StageIcon stage={stage} />
				<span className="text-ui-label text-ink">{t(stage)}</span>
				<span className="text-body-sm text-mute tabular-nums">{amount(count)}</span>
			</h2>
			{children}
		</section>
	);
}

/** The stages holding no one while `show`, as Linear lists its hidden columns; nothing with none. */
export function HiddenColumns({ stages, show }: { stages: readonly Stage[]; show: boolean }) {
	const t = useTranslations("views");
	if (!show || stages.length === 0) return null;
	return (
		<section className="flex w-[22rem] shrink-0 flex-col gap-2 px-1">
			<h2 className="flex h-11 items-center gap-1.5 px-2 text-ui-label text-body">
				<ChevronDown className="size-3 text-mute" aria-hidden />
				{t("hidden")}
			</h2>
			<ul className="flex flex-col gap-2">
				{stages.map((stage) => (
					<HiddenColumn key={stage} stage={stage} />
				))}
			</ul>
		</section>
	);
}

/** A hidden column: its stage's icon and name, and its count of none at the end. */
function HiddenColumn({ stage }: { stage: Stage }) {
	const t = useTranslations("billing.stages");
	return (
		<li className="flex h-10 items-center gap-2 rounded-[8px] bg-group/50 px-3.5">
			<StageIcon stage={stage} />
			<span className="flex-1 truncate text-ui-label text-ink">{t(stage)}</span>
			<span className="text-body-sm text-mute tabular-nums">0</span>
		</li>
	);
}

/** Placeholder lanes, each with keys for its cards, which have no ids of their own. */
const SKELETON_LANES = [
	{ id: "first", cards: ["one", "two", "three"] },
	{ id: "second", cards: ["one", "two"] },
	{ id: "third", cards: ["one"] },
];

/** The board while it loads, in its shape. Screen readers hear `label`. */
export function BoardSkeleton({ label }: { label: string }) {
	return (
		<div role="status" data-board className={board.frame}>
			<span className="sr-only">{label}</span>
			{SKELETON_LANES.map((lane) => (
				<LaneSkeleton key={lane.id} cards={lane.cards} />
			))}
		</div>
	);
}

/** A lane while it loads: its mark and name, over a placeholder card per key of `cards`. */
function LaneSkeleton({ cards }: { cards: readonly string[] }) {
	return (
		<div className={board.lane}>
			<div className={board.header}>
				<Skeleton className="size-3.5 shrink-0 rounded-full" />
				<Skeleton className="h-3.5 w-28" />
			</div>
			<div className={board.cards}>
				<CardsSkeleton cards={cards} />
			</div>
		</div>
	);
}

/** Placeholder cards, one per key of `cards`. */
export function CardsSkeleton({ cards }: { cards: readonly string[] }) {
	return (
		<div className="flex flex-col gap-2">
			{cards.map((key, index) => (
				<CardSkeleton key={key} index={index} />
			))}
		</div>
	);
}

/**
 * The card at `index` while it loads, its title and first line as wide as the card's place makes
 * them (varied), so the cards are as uneven as their text.
 */
function CardSkeleton({ index }: { index: number }) {
	return (
		<div className={cx(board.card, "gap-2")}>
			<div className={board.title}>
				<Skeleton className="size-3.5 shrink-0 rounded-full" />
				<Skeleton className="h-3.5" width={varied(index, { min: 6, max: 10, unit: "rem" })} />
			</div>
			<div className={cx(board.lines, "gap-2")}>
				<Skeleton className="h-3" width={varied(index + 1, { min: 7, max: 11, unit: "rem" })} />
				<Skeleton className="h-3 w-24" />
			</div>
		</div>
	);
}
