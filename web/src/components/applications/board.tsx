"use client";

/**
 * The candidate's applications as a board (common/board.tsx): a lane per stage, the earliest
 * first, its applications as cards, the latest first. Every stage has its lane, one holding none
 * included, so the candidate sees the whole way ahead; while filtering, only the stages holding a
 * match do, so no lane is empty because of the filters.
 *
 *   ⌕ Candidate analysis 1   ▶ Screening interview 1   ✓ Assessment 0   </> Technical interview 0
 *   ┌────────────────────┐   ┌────────────────────┐
 *   │ ◑ Backend Engineer │   │ ● Staff Engineer   │
 *   └────────────────────┘   └────────────────────┘
 */

import { STAGES, type Stage } from "@xhire/common";
import { cx } from "class-variance-authority";

import { readNextStep, readStageStatus } from "@/applications/progress";
import {
	ApplicationLink,
	type Placed,
	StandingIcon,
	StandingText,
	StepButton,
} from "@/components/applications/standing";
import { board, Lane } from "@/components/common/board";
import { Basics, Title } from "@/components/jobs/row";

/** A stage and the applications at it. */
type Filled = { stage: Stage; placed: Placed[] };

/**
 * The board of these applications; `filtered` while the filters narrow them, which keeps only the
 * stages holding any.
 *   2 applications, 1 at analysis and 1 at screening → 4 lanes; filtered → those 2 lanes
 */
export function ApplicationBoard({ placed, filtered }: { placed: Placed[]; filtered: boolean }) {
	/** Each stage with the applications at it. */
	const columns = STAGES.map((stage) => ({
		stage,
		placed: placed.filter((each) => each.stage === stage),
	}));

	/** Every stage, or, while filtering, only those holding a match. */
	const shown = columns.filter((column) => !filtered || column.placed.length > 0);

	return (
		<div className={board.frame}>
			{shown.map((column) => (
				<Column key={column.stage} column={column} />
			))}
		</div>
	);
}

/** A stage's lane: its header, over its cards. */
function Column({ column }: { column: Filled }) {
	return (
		<Lane stage={column.stage} count={column.placed.length}>
			<Cards placed={column.placed} />
		</Lane>
	);
}

/** A lane's cards; nothing for a stage holding none, whose lane stays empty under its header. */
function Cards({ placed }: { placed: Placed[] }) {
	if (placed.length === 0) return null;
	return (
		<ul className={board.cards}>
			{placed.map((each) => (
				<Card key={each.application.id} placed={each} />
			))}
		</ul>
	);
}

/**
 * An application's card, the whole of it opening the application (ApplicationLink): where it stands
 * as an icon beside its job's title, the job's basics and where it stands in words under the title,
 * then the candidate's next step when one waits on them.
 */
function Card({ placed }: { placed: Placed }) {
	const application = placed.application;
	const status = readStageStatus(placed.journey);
	return (
		<li className={cx(board.card, board.hover)}>
			<ApplicationLink application={application} />
			<div className={board.title}>
				<StandingIcon status={status} />
				<Title role={application.job.role} />
			</div>
			<div className={board.lines}>
				<Basics job={application.job} />
				<StandingText status={status} />
				<CardStep placed={placed} />
			</div>
		</li>
	);
}

/** The card's next step, under where it stands; nothing when none waits. */
function CardStep({ placed }: { placed: Placed }) {
	const step = readNextStep(placed.journey);
	if (step === null) return null;
	return (
		<div className="mt-1.5 flex">
			<StepButton step={step} view="columns" />
		</div>
	);
}
