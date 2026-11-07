"use client";

import { ChevronDown } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { readNextStep, readStageStatus } from "@/applications/progress";
import {
	ApplicationLink,
	type GroupStage,
	type Placed,
	StandingIcon,
	StandingText,
	StepButton,
} from "@/components/applications/standing";
import { StageIcon } from "@/components/common/stage";
import { Basics, Title } from "@/components/jobs/row";

/** The board's columns, in the order an application goes through them: from the right in Arabic. */
const COLUMNS: readonly GroupStage[] = ["analysis", "screening", "assessment", "technical"];

/** A column and the applications in it. */
type Filled = { stage: GroupStage; placed: Placed[] };

/**
 * The candidate's applications as a Linear board: a lane per stage holding applications, in the
 * order an application goes through them (COLUMNS), each headed by its stage's icon, name and how
 * many it holds, its applications as cards, the latest first. A stage holding none takes no lane:
 * it is listed among the hidden columns at the board's end, as Linear hides empty ones. Lanes run
 * the board's height; a narrow screen scrolls them sideways.
 *
 *   ⌕ Candidate analysis 1   ▶ Screening interview 1                 ▾ Hidden columns
 *   ┌────────────────────┐   ┌────────────────────┐                  ✓ Assessment          0
 *   │ ◑ Senior Full Stack│   │ ● Staff Software   │                  </> Technical interview 0
 *   │   Senior · Hybrid  │   │   Lead · Remote    │
 *   │   Under analysis   │   │   Finished 2 Nov   │
 *   └────────────────────┘   └────────────────────┘
 */
export function ApplicationBoard({ placed }: { placed: Placed[] }) {
	const columns = COLUMNS.map((stage) => ({
		stage,
		placed: placed.filter((each) => each.stage === stage),
	}));
	return (
		<div className="flex min-h-0 flex-1 gap-2 overflow-x-auto p-2">
			{columns.map((column) => (
				<Lane key={column.stage} column={column} />
			))}
			<HiddenColumns columns={columns.filter((column) => column.placed.length === 0)} />
		</div>
	);
}

/**
 * A stage's lane, the group fill at half strength so it sits between the panel and its cards, with
 * 10px corners: its header, then its cards. Nothing for a stage holding none (HiddenColumns).
 */
function Lane({ column }: { column: Filled }) {
	if (column.placed.length === 0) return null;
	return (
		<section className="flex w-[22rem] shrink-0 flex-col rounded-[10px] bg-group/50">
			<LaneHeader stage={column.stage} count={column.placed.length} />
			<ul className="flex flex-col gap-2 px-2 pb-2">
				{column.placed.map((each) => (
					<Card key={each.application.id} placed={each} />
				))}
			</ul>
		</section>
	);
}

/** A lane's header, 44px as Linear's: the stage's icon, its name, and how many it holds in grey. */
function LaneHeader({ stage, count }: { stage: GroupStage; count: number }) {
	const t = useTranslations("application.stages");
	const format = useFormatter();
	return (
		<h2 className="flex h-11 shrink-0 items-center gap-2 px-3.5">
			<StageIcon stage={stage} />
			<span className="text-ui-label text-ink">{t(`${stage}.title`)}</span>
			<span className="text-body-sm text-mute tabular-nums">
				{format.number(count, { numberingSystem: "latn" })}
			</span>
		</h2>
	);
}

/**
 * One application's card, as Linear's board cards (DESIGN.md §7: raised, 8px corners, its hairline
 * ring, which strengthens on hover): where it stands as an icon beside its job's title, the job's
 * basics and where it stands in words under the title, then the candidate's next step when one
 * waits on them. The whole card opens the application (ApplicationLink).
 */
function Card({ placed }: { placed: Placed }) {
	const application = placed.application;
	const status = readStageStatus(placed.journey);
	return (
		<li className="relative flex flex-col gap-1 rounded-[8px] bg-card p-3 shadow-card transition-shadow duration-150 hover:shadow-select-hover">
			<ApplicationLink application={application} />
			<div className="flex min-w-0 items-center gap-2">
				<StandingIcon status={status} />
				<Title role={application.job.role} />
			</div>
			<div className="flex min-w-0 flex-col gap-1 ps-5.5">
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

/**
 * The stages holding no application, at the board's end as Linear lists its hidden columns: a
 * label, then a block per stage, its icon, name and its count of none. Nothing while every stage
 * holds some.
 */
function HiddenColumns({ columns }: { columns: Filled[] }) {
	const t = useTranslations("applications.views");
	if (columns.length === 0) return null;
	return (
		<section className="ms-auto flex w-[22rem] shrink-0 flex-col gap-2 px-1">
			<h2 className="flex h-11 items-center gap-1.5 px-2 text-ui-label text-body">
				<ChevronDown className="size-3 text-mute" aria-hidden />
				{t("hidden")}
			</h2>
			<ul className="flex flex-col gap-2">
				{columns.map((column) => (
					<HiddenColumn key={column.stage} stage={column.stage} />
				))}
			</ul>
		</section>
	);
}

/** A hidden column: its stage's icon and name, and its count of none at the end. */
function HiddenColumn({ stage }: { stage: GroupStage }) {
	const t = useTranslations("application.stages");
	const format = useFormatter();
	return (
		<li className="flex h-10 items-center gap-2 rounded-[8px] bg-group/50 px-3.5">
			<StageIcon stage={stage} />
			<span className="flex-1 truncate text-ui-label text-ink">{t(`${stage}.title`)}</span>
			<span className="text-body-sm text-mute tabular-nums">
				{format.number(0, { numberingSystem: "latn" })}
			</span>
		</li>
	);
}
