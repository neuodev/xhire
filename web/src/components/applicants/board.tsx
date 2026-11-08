"use client";

/**
 * A job's applicants as a board (common/board.tsx), drawn as the candidate's applications are: a
 * lane per stage someone is at, the earliest first, a card per applicant, each opening their
 * application; with `empty` the other stages are listed under the hidden columns. Each lane
 * scrolls on its own and reads its next page as its end scrolls into view; the page itself never
 * scrolls (`data-board`, page.tsx). No card is dragged: the engine moves applicants between stages.
 */

import { route, STAGES, type Stage } from "@xhire/common";
import type { ApplicantState, Page } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Avatar } from "@/components/applicants/avatar";
import type { ApplicantRow, Scope } from "@/components/applicants/list";
import {
	AVATAR_SIZE,
	Name,
	type Shown,
	StateMark,
	useDetails,
} from "@/components/applicants/properties";
import { toQuery } from "@/components/applicants/query";
import { board, CardsSkeleton, HiddenColumns, Lane } from "@/components/common/board";
import { MoreRows } from "@/components/common/more";
import { usePages } from "@/hooks/pages";
import { pageApplicants } from "@/server/applicants";

/**
 * The board, each lane from its `first` page. `reading` names the board's reading, so each lane
 * starts over when the order or the search changes.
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
	return (
		<div data-board className={board.frame}>
			{STAGES.filter((stage) => counts[stage] > 0).map((stage) => (
				<Column
					key={`${stage} ${reading}`}
					scope={scope}
					stage={stage}
					count={counts[stage]}
					first={stages[stage]}
					properties={properties}
				/>
			))}
			<HiddenColumns stages={STAGES.filter((stage) => counts[stage] === 0)} show={empty} />
		</div>
	);
}

/** Placeholder cards for the next page, as it scrolls into view. */
const MORE_CARDS = ["one", "two"];

/**
 * A stage's lane, its cards its `first` page then each next one. They are inset a pixel from the
 * top so their rings stay whole, and positioned so that the next page's sr-only text is clipped
 * here: otherwise it is placed on the panel, as deep as the cards run, and stretches its scroll.
 */
function Column({
	scope,
	stage,
	count,
	first,
	properties,
}: Shown & { scope: Scope; stage: Stage; count: number; first: Page<ApplicantRow> }) {
	const pages = usePages({ load: (after) => pageApplicants({ ...scope, stage, after }), first });
	return (
		<Lane stage={stage} count={count}>
			<div className={cx(board.cards, "relative min-h-0 overflow-y-auto pt-px")}>
				<ul className="flex flex-col gap-2">
					{pages.items.map((row) => (
						<Card key={row.id} scope={scope} row={row} properties={properties} />
					))}
				</ul>
				<MoreRows pages={pages}>
					<CardsSkeleton cards={MORE_CARDS} />
				</MoreRows>
			</div>
		</Lane>
	);
}

/**
 * An applicant's card, opening their application: their state's mark beside their name, their
 * photo at its end as Linear's assignee, then what the display shows under the name.
 */
function Card({ scope, row, properties }: Shown & { scope: Scope; row: ApplicantRow }) {
	const details = useDetails(row, properties);
	return (
		<li>
			<Link
				href={route(
					"rApplicant",
					{ id: scope.jobId, applicationId: row.id },
					{ query: toQuery(scope.filters) },
				)}
				data-track="open-applicant"
				className={cx(
					board.card,
					board.hover,
					"focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link",
				)}
			>
				<span className={board.title}>
					<StateMark state={row.progress.state} />
					<Name person={row.person} className="min-w-0 flex-1 text-label-sm" />
					<Avatar person={row.person} size={AVATAR_SIZE} />
				</span>
				<span className={board.lines}>
					<CardLine text={details} />
					<State state={row.progress.state} show={properties.includes("state")} />
					<Applied at={row.createdAt} show={properties.includes("applied")} />
				</span>
			</Link>
		</li>
	);
}

/** One of the card's lines, in grey, cut to its width; nothing without text. */
function CardLine({ text }: { text: string | null }) {
	if (text === null) return null;
	return <span className="truncate text-body-sm text-mute">{text}</span>;
}

/** Where the applicant stands, in words, while shown. */
function State({ state, show }: { state: ApplicantState; show: boolean }) {
	const t = useTranslations("applicants.states");
	if (!show) return null;
	return <CardLine text={t(state)} />;
}

/** The day the applicant applied while shown: "Applied 24 Oct". */
function Applied({ at, show }: { at: number; show: boolean }) {
	const t = useTranslations("applicants");
	const format = useFormatter();
	if (!show) return null;
	const date = format.dateTime(at, { day: "numeric", month: "short", numberingSystem: "latn" });
	return <CardLine text={t("applied", { date })} />;
}
