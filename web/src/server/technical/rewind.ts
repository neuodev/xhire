/**
 * Development only: the command palette's four rewinds of the technical interview
 * (components/dev/technical.tsx). A server action is an endpoint anyone can call, so each refuses
 * outside `next dev`, and acts only on an application to the recruiter's own organization's job, or
 * the candidate's own application (requireDevApplication).
 */
"use server";

import { type InterviewId, isReviewPending, storage } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { deleteAll } from "@/server/bucket";
import { type DevTarget, requireDevApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/** Why an application rewound to before its technical interview had its run ended, as Temporal's history shows it. */
const REWIND_PRE_TECHNICAL_REASON =
	"Rewound to before the technical interview's plan in development: its charge, plan and invitation are deleted, to do them again";

/**
 * Takes the application back to before the technical interview's plan, before its charge is held, its plan
 * written and the candidate invited, and runs its workflow again from there, paying Sonnet for a new
 * plan, as server/assessments/rewind.ts does for the assessment:
 *
 *   1. one whose assessment was never evaluated is refused, before anything changes;
 *   2. its open run is ended, so nothing writes while the rest is deleted;
 *   3. the interview's rows are deleted from D1 (models.dev.rewindPreTechnicalPlan);
 *   4. the interview's folder (its plan, its calls, and what was sent to write the plan and evaluate
 *      the call), and the HEAD packed for it, are deleted from the bucket;
 *   5. `advance` is sent, which starts a fresh run, finding the assessment evaluated.
 *
 * Screening, the screening interview and the assessment stay, and so do the application, the
 * candidate and their CV.
 */
export async function rewindPreTechnicalPlan(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const { applicationId } = await requireDevApplication(target);
	/** Step 1: nothing has changed yet when one never evaluated is refused. */
	const evaluation = await models.assessments.evaluations.readEvaluation(applicationId);
	if (evaluation === null) throw new Error("This candidate's assessment was never evaluated");
	/** Steps 2 to 5, in that order: the run ended before anything it could write is deleted. */
	await workflows().application.terminate(applicationId, REWIND_PRE_TECHNICAL_REASON);
	await models.dev.rewindPreTechnicalPlan(applicationId);
	await deleteAll([
		TECHNICAL.folder(applicationId),
		storage.applications.assessment.head(applicationId),
	]);
	await workflows().application.signal(applicationId, "advance", {
		from: { name: "assessment", sub: "evaluated" },
	});
}

/** The technical interview's folder (storage in @xhire/common). */
const TECHNICAL = storage.applications.interviews.technical;

/** Why an application reopened at its technical interview's invitation had its run ended. */
const REOPEN_TECHNICAL_REASON =
	"Rewound to just after the technical interview's invitation in development: its calls are wiped, its plan kept";

/**
 * Undoes everything done after the candidate was invited to the technical interview: the interview
 * they were invited to is reopened, its plan kept, so the call holds the assessment review again
 * with no Sonnet asked, as rewindPostScreeningInterviewInvitation (server/inspect.ts) does for the
 * screening interview:
 *
 *   1. one with no planned invitation to go back to is refused, before anything changes: never
 *      invited, or invited with no plan (rewindPreTechnicalPlan writes one, invited after);
 *   2. its open run is ended, so nothing writes while the rest is wiped;
 *   3. D1 takes the interview back to just invited, its plan kept and all its calls wrote gone, its
 *      charge held again (models.dev.reopenTechnicalInterview);
 *   4. its calls, what evaluating them sent Clef and the request for its summary are deleted from the
 *      bucket; its plan, and the HEAD packed for it, stay;
 *   5. a `resume` is sent, which starts a fresh run, finding the candidate invited: it waits for
 *      the call.
 */
export async function rewindPostTechnicalInterviewInvitation(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const { applicationId } = await requireDevApplication(target);
	/** Step 1: a plan of no sections means no planned invitation to go back to. */
	const interview = await models.interviews.readByKind({ applicationId, kind: "technical" });
	const sections = await readPlannedSections(interview?.id);
	if (sections === 0)
		throw new Error(
			"This application has no planned technical interview to go back to: rewind to before the technical interview's plan instead",
		);
	/** Steps 2 to 5, in that order: the run ended before anything it could write is wiped. */
	await workflows().application.terminate(applicationId, REOPEN_TECHNICAL_REASON);
	await models.dev.reopenTechnicalInterview({ applicationId, now: Date.now() });
	await deleteAll([
		TECHNICAL.calls.folder(applicationId),
		TECHNICAL.prompts.evaluation.folder(applicationId),
		TECHNICAL.prompts.summary.folder(applicationId),
	]);
	await workflows().application.signal(applicationId, "resume", {});
}

/** Why an application rewound to just before its coding question had its run ended. */
const REWIND_PRE_CODING_QUESTION_REASON =
	"Rewound to just before the technical interview's coding question in development: the review kept, what the coding question wrote wiped";

/**
 * Takes the technical interview back to the moment its assessment review ended, just before its
 * coding question, so a call joined next opens on the coding question with the minutes it had then:
 *
 *   1. one with no review ended to go back to is refused, before anything changes: no planned
 *      interview, or a question of its plan not done or skipped;
 *   2. its open run is ended, so nothing writes while the rest is wiped;
 *   3. D1 keeps the review as held, wipes what the coding question wrote, cuts the calls' time at
 *      the review's end, reopens the interview and holds its charge again
 *      (models.dev.rewindPreCodingQuestion);
 *   4. a `resume` is sent, which starts a fresh run, finding the interview started: it waits for
 *      the call.
 *
 * The calls' files stay in the bucket, as the review's were recorded in them.
 */
export async function rewindPreCodingQuestion(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const { applicationId } = await requireDevApplication(target);
	/** Step 1: nothing has changed yet when a review still going is refused. */
	const interview = await models.interviews.readByKind({ applicationId, kind: "technical" });
	const ended = await isReviewEnded(interview?.id);
	if (!ended)
		throw new Error(
			"The assessment review has not ended: there is no coding question to go back to",
		);
	/** Steps 2 to 4, in that order: the run ended before anything it could write is wiped. */
	await workflows().application.terminate(applicationId, REWIND_PRE_CODING_QUESTION_REASON);
	await models.dev.rewindPreCodingQuestion({ applicationId, now: Date.now() });
	await workflows().application.signal(applicationId, "resume", {});
}

/** Why an application rewound to just before its technical interview's evaluation had its run ended. */
const REWIND_PRE_TECHNICAL_EVALUATION_REASON =
	"Rewound to just before the technical interview's evaluation in development: the call kept, its evaluation deleted, to evaluate it again";

/**
 * Takes the application back to the moment its technical interview ended, before it was evaluated, and
 * runs its workflow again from there, so it evaluates the same call again, as a change to the evaluation
 * is tried, as rewindPreScreeningEvaluation (server/inspect.ts) does for the screening interview:
 *
 *   1. one whose technical interview has not ended is refused, before anything changes;
 *   2. its open run is ended, so nothing writes while the rest is deleted;
 *   3. its evaluation, score and what it cost are deleted from D1, its charge held again
 *      (models.dev.rewindPreTechnicalEvaluation);
 *   4. the prompts of its evaluation and summary are deleted from the bucket; the calls, the plan and
 *      the HEAD stay;
 *   5. a `resume` is sent, which starts a fresh run, finding the interview ended and its charge held:
 *      it evaluates it again.
 */
export async function rewindPreTechnicalEvaluation(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const { applicationId } = await requireDevApplication(target);
	/** Step 1: nothing has changed yet when an interview not ended is refused. */
	const interview = await models.interviews.readByKind({ applicationId, kind: "technical" });
	if (interview?.status !== "completed")
		throw new Error(
			"The technical interview has not ended yet: there is nothing to evaluate again",
		);
	/** Steps 2 to 5, in that order: the run ended before anything it could write is deleted. */
	await workflows().application.terminate(applicationId, REWIND_PRE_TECHNICAL_EVALUATION_REASON);
	await models.dev.rewindPreTechnicalEvaluation(applicationId);
	await deleteAll([
		TECHNICAL.prompts.evaluation.folder(applicationId),
		TECHNICAL.prompts.summary.folder(applicationId),
	]);
	await workflows().application.signal(applicationId, "resume", {});
}

/**
 * Whether the interview's assessment review has ended: it has a plan, and none of its questions is
 * still to finish; false for no interview.
 */
async function isReviewEnded(interviewId: InterviewId | undefined): Promise<boolean> {
	if (interviewId === undefined) return false;
	/** A plan of no sections has no review to end: [] → false, every question done → true. */
	const sections = await models.interviews.readSections(interviewId);
	return sections.length > 0 && !isReviewPending(sections);
}

/** How many sections the interview's plan has; none for no interview. */
async function readPlannedSections(interviewId: InterviewId | undefined): Promise<number> {
	if (interviewId === undefined) return 0;
	const sections = await models.interviews.readSections(interviewId);
	return sections.length;
}
