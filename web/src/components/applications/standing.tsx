"use client";

import { route } from "@xhire/common";
import type { ListedApplication } from "@xhire/db/schemas";
import { ClipboardCheck, CodeXml, type LucideIcon, ScanSearch, Video } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import {
	type Journey,
	type NextStep,
	readCurrentStage,
	readJourney,
	type Stage,
	type StageStatus,
	type StepAction,
} from "@/applications/progress";
import { ButtonLink } from "@/components/common/button";
import { type Status, StatusIcon } from "@/components/common/status";

/**
 * The parts of where an application stands, as both views of the candidate's applications show it
 * (list.tsx, board.tsx): its status as an icon and in words, the next step's button, and the link
 * that opens the application from anywhere on its row or card.
 */

/** A stage the candidate's applications are grouped by: every stage but the application itself. */
export type GroupStage = Exclude<Stage, "applied">;

/** An application with where it stands, read once for both views (applications/progress.ts). */
export type Placed = { application: ListedApplication; journey: Journey; stage: GroupStage };

/**
 * Each stage's icon, heading its section in the list and its column on the board, as Linear heads
 * a group with its status: reading the CV, a video call, a task to hand in, code.
 */
const STAGE_ICONS: Record<GroupStage, LucideIcon> = {
	analysis: ScanSearch,
	screening: Video,
	assessment: ClipboardCheck,
	technical: CodeXml,
};

/** A stage's icon (STAGE_ICONS), decorative: its name is beside it. */
export function StageIcon({ stage }: { stage: GroupStage }) {
	const Icon = STAGE_ICONS[stage];
	return <Icon className="size-3.5 shrink-0 text-mute" aria-hidden />;
}

/** The applications with where each stands at `now`, the moment the server drew the page. */
export function placeApplications(applications: ListedApplication[], now: number): Placed[] {
	return applications.map((application) => {
		const journey = readJourney({ application, now });
		return { application, journey, stage: readCurrentStage(journey) };
	});
}

/**
 * The link opening the application, laid over its whole row or card (the one positioned around
 * it), named for the job, with a focus ring around all of it; what sits above it (the step's
 * button) stays clickable.
 */
export function ApplicationLink({ application }: { application: ListedApplication }) {
	const t = useTranslations("dashboard");
	return (
		<Link
			href={route("cApplication", { id: application.id })}
			data-track="open-application"
			aria-label={readTitle(application.job.role, t("untitled"))}
			className="absolute inset-0 rounded-[8px] focus-visible:outline-2 focus-visible:outline-link"
		/>
	);
}

/** The job's title, as the link is named: its role, or `untitled` for one with none. */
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

/** Where the application stands in its stage, as an icon (STATUS_ICONS). */
export function StandingIcon({ status }: { status: StageStatus }) {
	return <StatusIcon status={STATUS_ICONS[status.kind]} />;
}

/**
 * Where the application stands in its stage, in words, its date short with Western digits:
 *   ready until 13 Nov → "Open until 13 Nov";  in review since 27 Oct → "In review since 27 Oct"
 */
export function StandingText({ status }: { status: StageStatus }) {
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
		<span className="shrink-0 truncate text-body-sm whitespace-nowrap text-mute">
			{describe(status)}
		</span>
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
 * The candidate's next step as a button, a secondary one so a list of them stays quiet, above the
 * application's link, its analytics id the step's and the view's (applications-list-start-screening);
 * nothing when nothing waits on them.
 */
export function StepButton({ step, view }: { step: NextStep | null; view: "list" | "columns" }) {
	const t = useTranslations("application.stages");
	if (step === null) return null;
	return (
		<ButtonLink
			href={step.href}
			variant="secondary"
			track={`applications-${view}-${step.action}`}
			className="relative z-1 shrink-0"
		>
			{t(STEP_LABELS[step.action])}
		</ButtonLink>
	);
}
