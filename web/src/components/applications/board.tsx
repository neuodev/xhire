"use client";

/**
 * The candidate's applications as a board (common/board.tsx): a lane per stage holding any, the
 * earliest first, its applications as cards, the latest first; with `empty` the other stages are
 * listed under the hidden columns.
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
import { board, HiddenColumns, Lane } from "@/components/common/board";
import { Basics, Title } from "@/components/jobs/row";

/** A stage and the applications at it. */
type Filled = { stage: Stage; placed: Placed[] };

/** The board of these applications. */
export function ApplicationBoard({ placed, empty }: { placed: Placed[]; empty: boolean }) {
	/** Each stage with the applications at it. */
	const columns = STAGES.map((stage) => ({
		stage,
		placed: placed.filter((each) => each.stage === stage),
	}));

	/** The stages holding none. */
	const hidden = columns.filter((column) => column.placed.length === 0);

	return (
		<div className={board.frame}>
			{columns.map((column) => (
				<Column key={column.stage} column={column} />
			))}
			<HiddenColumns stages={hidden.map((column) => column.stage)} show={empty} />
		</div>
	);
}

/** A stage's lane of cards; nothing for one holding none. */
function Column({ column }: { column: Filled }) {
	if (column.placed.length === 0) return null;
	return (
		<Lane stage={column.stage} count={column.placed.length}>
			<ul className={board.cards}>
				{column.placed.map((each) => (
					<Card key={each.application.id} placed={each} />
				))}
			</ul>
		</Lane>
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
