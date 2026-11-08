import { type ApplicationId, route } from "@xhire/common";
import {
	type AssessmentSubmission,
	type Interview,
	type InterviewStanding,
	interviewStanding,
} from "@xhire/db/schemas";

import type { Status } from "@/components/common/status";

/**
 * Where a candidate's application stands, worked out from its interviews and its assessment's
 * submission: for its own page's timeline (components/applications/timeline.tsx), and for their list
 * of applications, which groups them by stage and puts each one's next step at hand. One reading for
 * both, so they never disagree.
 */

/**
 * The stages an application goes through, in order: sent, then the product's own stages
 * (@xhire/common, STAGES): candidate analysis, the screening interview, the assessment and the
 * technical interview.
 */
export const STAGES = ["applied", "analysis", "screening", "assessment", "technical"] as const;

/** One of STAGES. */
export type Stage = (typeof STAGES)[number];

/** The stages held as live video interviews with our agent. */
export type InterviewStage = "screening" | "technical";

/**
 * Where an interview stands for the candidate, with what its stage tells: while open, until when
 * and the page it is held on; once over, when the invitation ran out, or when it ended.
 */
export type InterviewReach =
	| { standing: "not-invited" }
	| {
			standing: "open";
			expiresAt: number;
			href: string;
			/** Whether its first question has begun, so it stopped before it finished. */
			started: boolean;
	  }
	| { standing: "dormant"; expiresAt: number }
	| { standing: "completed"; endedAt: number };

/** An interview the candidate was invited to: every InterviewReach but not-invited. */
type InvitedInterview = Exclude<InterviewReach, { standing: "not-invited" }>;

/**
 * How far the candidate reached in an interview (null before the invitation) at `now` (@xhire/db,
 * interviewStanding): `href` is where it is held.
 *
 *   invited until Oct 25, now Oct 20      → { standing: "open", expiresAt: Oct 25, href, started: false }
 *   the same, a question begun            → { standing: "open", expiresAt: Oct 25, href, started: true }
 *   invited until Oct 25, now Oct 26      → { standing: "dormant", expiresAt: Oct 25 }
 *   completed on Oct 21                   → { standing: "completed", endedAt: Oct 21 }
 */
export function readInterviewReach(
	interview: Interview | null,
	now: number,
	href: string,
): InterviewReach {
	const standing = interviewStanding(interview, now);
	if (interview === null || standing === "not-invited") return { standing: "not-invited" };
	if (standing === "open")
		return {
			standing,
			expiresAt: interview.expiresAt,
			href,
			started: interview.startedAt !== null,
		};
	if (standing === "dormant") return { standing, expiresAt: interview.expiresAt };
	if (interview.endedAt === null) throw new Error(`Interview ${interview.id} completed unended`);
	return { standing, endedAt: interview.endedAt };
}

/**
 * Where the assessment stands for the candidate, with what its stage tells: while open, the page
 * it is on; once submitted, when, as it is in review from then, until the candidate is invited to
 * the technical interview, which only an assessment that passed its review leads to.
 */
export type AssessmentReach =
	| { standing: "not-invited" }
	| { standing: "open"; href: string }
	| { standing: "in-review"; submittedAt: number }
	| { standing: "passed"; submittedAt: number };

/**
 * How far the candidate reached in the assessment, from its submission (null before it is
 * assigned) and the technical interview (null before they are invited to it): `href` is its page.
 *
 *   assigned, not submitted                      → { standing: "open", href }
 *   submitted on Oct 27                          → { standing: "in-review", submittedAt: Oct 27 }
 *   submitted on Oct 27, invited to the technical → { standing: "passed", submittedAt: Oct 27 }
 */
export function readAssessmentReach({
	submission,
	technical,
	href,
}: {
	submission: AssessmentSubmission | null;
	technical: Interview | null;
	href: string;
}): AssessmentReach {
	if (submission === null) return { standing: "not-invited" };
	if (submission.submittedAt === null) return { standing: "open", href };
	if (technical !== null) return { standing: "passed", submittedAt: submission.submittedAt };
	return { standing: "in-review", submittedAt: submission.submittedAt };
}

/** How far the candidate reached in each stage they are invited to. */
export type Journey = {
	screening: InterviewReach;
	assessment: AssessmentReach;
	technical: InterviewReach;
};

/**
 * The application's journey at `now`, from its screening interview, its assessment's submission
 * and its technical interview, each null before its stage, each leading to its page.
 */
export function readJourney({
	application,
	now,
}: {
	application: {
		id: ApplicationId;
		screening: Interview | null;
		submission: AssessmentSubmission | null;
		technical: Interview | null;
	};
	now: number;
}): Journey {
	const id = application.id;
	return {
		screening: readInterviewReach(application.screening, now, route("cScreeningInterview", { id })),
		assessment: readAssessmentReach({
			submission: application.submission,
			technical: application.technical,
			href: route("cAssessment", { id }),
		}),
		technical: readInterviewReach(application.technical, now, route("cTechnicalInterview", { id })),
	};
}

/**
 * How far the application has got: the last stage done, and the one under way, if any, `review`
 * once the candidate's part of it is done and it awaits a review.
 */
export type Progress = { done: Stage; current: Stage | null; review?: true };

/**
 * How far the application has got, by where its screening interview stands, before the candidate
 * is invited to the assessment (see readProgress).
 *
 *   not invited  → applied done, analysis under way
 *   open         → analysis done, the screening interview under way
 *   dormant      → analysis done, the screening interview where it stopped
 *   completed    → the screening interview done, nothing under way
 */
const PROGRESS: Record<InterviewStanding, Progress> = {
	"not-invited": { done: "applied", current: "analysis" },
	open: { done: "analysis", current: "screening" },
	dormant: { done: "analysis", current: "screening" },
	completed: { done: "screening", current: null },
};

/**
 * How far the application has got: by its latest stage the candidate is invited to, the
 * technical interview, the assessment, then the screening interview.
 *
 *   technical completed  → the technical interview done, nothing under way
 *   technical invited    → the assessment done, the technical interview under way
 *   assessment open      → the screening interview done, the assessment under way
 *   assessment in review → the screening interview done, the assessment in review
 */
export function readProgress({ screening, assessment, technical }: Journey): Progress {
	if (technical.standing === "completed") return { done: "technical", current: null };
	if (technical.standing !== "not-invited") return { done: "assessment", current: "technical" };
	if (assessment.standing === "open") return { done: "screening", current: "assessment" };
	if (assessment.standing === "in-review")
		return { done: "screening", current: "assessment", review: true };
	return PROGRESS[screening.standing];
}

/**
 * How a stage stands: done, the current one (under way or in review), or still ahead. With the
 * screening interview open: applied and analysis are done, the screening interview current, the
 * assessment and the technical interview next.
 */
export type Standing = "done" | "current" | "in-review" | "next";

/**
 * How `stage` stands in `progress`: done up to and including its last stage done, then the one
 * under way or in review, the rest next.
 *   analysis done, the screening interview under way:
 *   analysis → done;  screening → current;  assessment → next
 */
export function readStanding(stage: Stage, { done, current, review }: Progress): Standing {
	if (STAGES.indexOf(stage) <= STAGES.indexOf(done)) return "done";
	if (stage !== current) return "next";
	return review ? "in-review" : "current";
}

/**
 * The stage the application is in, as the list groups it: the latest one the candidate is invited
 * to, whether under way or over; candidate analysis until the first invitation.
 *   the technical interview completed     → technical
 *   the assessment in review              → assessment
 *   the screening interview expired       → screening
 *   nothing yet                           → analysis
 */
export function readCurrentStage({
	screening,
	assessment,
	technical,
}: Journey): Exclude<Stage, "applied"> {
	if (technical.standing !== "not-invited") return "technical";
	if (assessment.standing !== "not-invited") return "assessment";
	if (screening.standing !== "not-invited") return "screening";
	return "analysis";
}

/**
 * Where the application stands in its stage (readCurrentStage), as its row says it:
 *   analyzing                 candidate analysis, under way
 *   ready, until              an interview open, not started
 *   stopped, until            an interview open, stopped partway
 *   expired, on               an interview whose invitation ran out
 *   finished, on              an interview held to the end
 *   assigned                  the assessment, to do
 *   in-review, since          the assessment, submitted
 */
export type StageStatus =
	| { kind: "analyzing" }
	| { kind: "ready"; until: number }
	| { kind: "stopped"; until: number }
	| { kind: "expired"; on: number }
	| { kind: "finished"; on: number }
	| { kind: "assigned" }
	| { kind: "in-review"; since: number };

/** The statuses an application can show, each drawn by its icon (common/status.tsx). */
export const APPLICATION_STATUSES = [
	"todo",
	"in-progress",
	"in-review",
	"done",
	"backlog",
] as const satisfies readonly Status[];

/** See APPLICATION_STATUSES. */
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/**
 * Each StageStatus as Linear's issue statuses: what waits on the candidate still to do, what is
 * under way amber, what awaits our review further along, what lapsed a dashed grey, what is over
 * done.
 */
const APPLICATION_STATUS_BY_KIND: Record<StageStatus["kind"], ApplicationStatus> = {
	analyzing: "in-progress",
	ready: "todo",
	stopped: "in-progress",
	expired: "backlog",
	finished: "done",
	assigned: "todo",
	"in-review": "in-review",
};

/** The status its icon shows and its filter finds it by: ready until Oct 25 → "todo". */
export function readApplicationStatus(status: StageStatus): ApplicationStatus {
	return APPLICATION_STATUS_BY_KIND[status.kind];
}

/** Where the application stands in its stage (StageStatus), by the latest one it reached. */
export function readStageStatus({ screening, assessment, technical }: Journey): StageStatus {
	if (technical.standing !== "not-invited") return readInterviewStatus(technical);
	if (assessment.standing === "open") return { kind: "assigned" };
	if (assessment.standing === "in-review")
		return { kind: "in-review", since: assessment.submittedAt };
	if (screening.standing !== "not-invited") return readInterviewStatus(screening);
	return { kind: "analyzing" };
}

/**
 * An interview's status:
 *   open until Oct 25, not started → ready until Oct 25;  started → stopped, until Oct 25
 *   expired Oct 25                 → expired on Oct 25
 *   completed Oct 21               → finished on Oct 21
 */
function readInterviewStatus(interview: InvitedInterview): StageStatus {
	if (interview.standing === "open") {
		if (interview.started) return { kind: "stopped", until: interview.expiresAt };
		return { kind: "ready", until: interview.expiresAt };
	}
	if (interview.standing === "dormant") return { kind: "expired", on: interview.expiresAt };
	return { kind: "finished", on: interview.endedAt };
}

/** What the candidate's next step does, which the primary action of its row is named for. */
export type StepAction =
	| "start-screening"
	| "continue-screening"
	| "open-assessment"
	| "start-technical"
	| "continue-technical";

/** The candidate's next step on an application: what it does, and the page it leads to. */
export type NextStep = { action: StepAction; href: string };

/**
 * The candidate's next step on the application, in its latest stage; null when nothing waits on
 * them (under analysis, in review, expired, or finished):
 *   the technical interview open, not started      → start-technical, its page
 *   the screening interview stopped partway        → continue-screening, its page
 *   the assessment assigned                        → open-assessment, its page
 *   the assessment in review, the screening open   → null: the screening is behind them
 */
export function readNextStep({ screening, assessment, technical }: Journey): NextStep | null {
	if (technical.standing !== "not-invited") return readInterviewStep(technical, "technical");
	if (assessment.standing === "open") return { action: "open-assessment", href: assessment.href };
	if (assessment.standing !== "not-invited") return null;
	if (screening.standing !== "not-invited") return readInterviewStep(screening, "screening");
	return null;
}

/** An interview's next step: starting or continuing it while open; none once over. */
function readInterviewStep(interview: InvitedInterview, stage: InterviewStage): NextStep | null {
	if (interview.standing !== "open") return null;
	if (interview.started) return { action: `continue-${stage}`, href: interview.href };
	return { action: `start-${stage}`, href: interview.href };
}
