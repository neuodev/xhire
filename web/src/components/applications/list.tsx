"use client";

import { route } from "@xhire/common";
import type { ListedApplication } from "@xhire/db/schemas";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import {
	type Journey,
	type NextStep,
	readCurrentStage,
	readJourney,
	readNextStep,
	readStageStatus,
	type Stage,
	type StageStatus,
	type StepAction,
} from "@/applications/progress";
import empty from "@/components/applications/drawings/empty.svg";
import { ButtonLink } from "@/components/common/button";
import { Empty } from "@/components/common/empty";
import { GroupHeader, ListRows, rowVariants } from "@/components/common/list";
import { Picture } from "@/components/common/picture";
import { type Status, StatusIcon } from "@/components/common/status";
import { RowBasics, RowTitle } from "@/components/jobs/row";

/** An application with where it stands, read once for its row (applications/progress.ts). */
type Placed = { application: ListedApplication; journey: Journey };

/** The stages the list groups by, the latest first, as what is furthest along matters most. */
const SECTIONS: readonly Exclude<Stage, "applied">[] = [
	"technical",
	"assessment",
	"screening",
	"analysis",
];

/**
 * The candidate's applications as a Linear list grouped by status: a section per stage they have
 * reached, the latest stage first (SECTIONS), each headed by its name and how many it holds, and
 * none for a stage no application is in. Within a section, the latest application first. Each row
 * says where it stands in its stage and puts the candidate's next step at hand (ApplicationRow).
 * Where each stands is read at `now`, the moment the server drew the page.
 *
 *   Technical interview  1
 *   ○ Senior Full Stack Engineer   Senior · Full-time · Hybrid   Open until 13 Nov  [Start the interview]
 *   Screening interview  2
 *   ● Staff Software Engineer      Lead · Full-time · Remote                Finished 2 Nov
 */
export function ApplicationList({
	applications,
	now,
}: {
	applications: ListedApplication[];
	now: number;
}) {
	const placed = applications.map((application) => ({
		application,
		journey: readJourney({ application, now }),
	}));
	return (
		<div className="flex flex-col">
			{SECTIONS.map((stage) => (
				<Section
					key={stage}
					stage={stage}
					placed={placed.filter(({ journey }) => readCurrentStage(journey) === stage)}
				/>
			))}
		</div>
	);
}

/** A stage's section: its header, then its applications' rows; nothing while it holds none. */
function Section({ stage, placed }: { stage: Exclude<Stage, "applied">; placed: Placed[] }) {
	const t = useTranslations("application.stages");
	const format = useFormatter();
	if (placed.length === 0) return null;
	return (
		<section>
			<GroupHeader
				title={t(`${stage}.title`)}
				count={format.number(placed.length, { numberingSystem: "latn" })}
			/>
			<ListRows>
				{placed.map((each) => (
					<ApplicationRow key={each.application.id} placed={each} />
				))}
			</ListRows>
		</section>
	);
}

/**
 * One application's row: where it stands in its stage as an icon (STATUS_ICONS), its job's title
 * and basics in grey (jobs/row.tsx), where it stands in words at the end, with its day, and the
 * candidate's next step after it, only when one waits on them. The whole row opens the
 * application: a link laid over it, named for the job, the button above it.
 *
 *   ○ Senior Full Stack Engineer   Senior · Full-time · Hybrid      Open until 13 Nov  [Start the interview]
 *   ● Staff Software Engineer      Lead · Full-time · Remote                 Finished 2 Nov
 */
function ApplicationRow({ placed }: { placed: Placed }) {
	const t = useTranslations("dashboard");
	const application = placed.application;
	const status = readStageStatus(placed.journey);
	return (
		<li className={rowVariants({ className: "relative" })}>
			<Link
				href={route("cApplication", { id: application.id })}
				data-track="open-application"
				aria-label={readTitle(application.job.role, t("untitled"))}
				className="absolute inset-0 rounded-[8px] focus-visible:outline-2 focus-visible:outline-link"
			/>
			<StatusIcon status={STATUS_ICONS[status.kind]} />
			<RowTitle role={application.job.role} />
			<RowBasics job={application.job} />
			<StatusText status={status} />
			<StepButton step={readNextStep(placed.journey)} />
		</li>
	);
}

/** The job's title, as the row's link is named: its role, or `untitled` for one with none. */
function readTitle(role: string | null, untitled: string): string {
	if (role === null) return untitled;
	return role;
}

/**
 * Each status as Linear's issue statuses (common/status.tsx): what waits on the candidate still to
 * do, what is under way or awaits our review amber, what lapsed a dashed grey, what is over done.
 */
const STATUS_ICONS: Record<StageStatus["kind"], Status> = {
	analyzing: "in-progress",
	ready: "todo",
	stopped: "in-progress",
	expired: "backlog",
	finished: "done",
	assigned: "todo",
	"in-review": "in-review",
};

/**
 * Where the application stands in its stage, in words, its date short with Western digits:
 *   ready until 13 Nov → "Open until 13 Nov";  in review since 27 Oct → "In review since 27 Oct"
 */
function StatusText({ status }: { status: StageStatus }) {
	const t = useTranslations("applications.status");
	const format = useFormatter();
	/** A day, short: "13 Nov". */
	const day = (at: number) =>
		format.dateTime(at, { day: "numeric", month: "short", numberingSystem: "latn" });

	/** The status's line, with its day once it has one. */
	function describe(shown: StageStatus): string {
		if (shown.kind === "ready" || shown.kind === "stopped")
			return t(shown.kind, { date: day(shown.until) });
		if (shown.kind === "expired" || shown.kind === "finished")
			return t(shown.kind, { date: day(shown.on) });
		if (shown.kind === "in-review") return t("review", { date: day(shown.since) });
		return t(shown.kind);
	}
	return (
		<span className="shrink-0 text-body-sm whitespace-nowrap text-mute">{describe(status)}</span>
	);
}

/**
 * The label of each next step's button, as the application's page names the same step
 * (application.stages.*).
 */
const STEP_LABELS: Record<StepAction, string> = {
	"start-screening": "screening.start",
	"continue-screening": "screening.continue",
	"open-assessment": "assessment.start",
	"start-technical": "technical.start",
	"continue-technical": "technical.continue",
};

/**
 * The candidate's next step as the row's button, a secondary one so a list of them stays quiet,
 * above the row's link, its analytics id the step's (applications-start-screening); nothing when
 * nothing waits on them.
 */
function StepButton({ step }: { step: NextStep | null }) {
	const t = useTranslations("application.stages");
	if (step === null) return null;
	return (
		<ButtonLink
			href={step.href}
			variant="secondary"
			track={`applications-${step.action}`}
			className="relative z-1 shrink-0"
		>
			{t(STEP_LABELS[step.action])}
		</ButtonLink>
	);
}

/**
 * The page while the candidate has applied to nothing, as Linear introduces an empty page: their
 * applications, that there are none yet, and the way to the jobs open to them.
 */
export function NoApplications() {
	const t = useTranslations("applications");
	return (
		<Empty
			picture={<EmptyApplications />}
			title={t("title")}
			intro={t("empty")}
			action={
				<ButtonLink href={route("cJobs")} track="browse-jobs">
					{t("browse")}
				</ButtonLink>
			}
		/>
	);
}

/**
 * A job card, its title, two chips and its status ring, with a dashed card behind it for the
 * next (drawings/empty.svg). The view is cropped to the strokes (from 0.25), so the front card
 * lines up with the text under it, mirrored in right-to-left pages, where the text starts on the
 * right.
 */
function EmptyApplications() {
	return <Picture src={empty} className="rtl:-scale-x-100" />;
}
