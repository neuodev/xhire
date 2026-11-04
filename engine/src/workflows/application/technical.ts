import { log } from "@temporalio/workflow";
import { type ApplicationId, type InterviewId, safe, storage } from "@xhire/common";
import type { InterviewRest, TechnicalReport, TechnicalSkipReason } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import type { ReadTechnical, TechnicalJudgement } from "@/activities/interview/technical";
import { spentOn } from "@/analysis/analyzed";
import { PLAN_MODEL, PLAN_USAGE } from "@/interview/shared";
import { VERSION as EVALUATION_VERSION } from "@/interview/technical/criteria";
import {
	buildCallSections,
	PLAN_VERSION,
	type Plan,
	type StoredPlan,
} from "@/interview/technical/plan";
import { buildSummary, findSkipReason } from "@/interview/technical/state";
import { VERSION as SCORE_VERSION, scoreTechnical } from "@/scoring/technical";
import {
	archiveHead,
	askForTechnicalPlan,
	collectTechnicalPlan,
	judgeTechnical,
	loadApplication,
	readTechnicalEvidence,
	readTechnicalPlanSources,
	saveInterview,
	saveInterviewEvaluation,
	sendInterviewInvitation,
	storeTechnicalPlan,
	storeTechnicalPlanPrompt,
} from "@/workflows/application/activities";
import { draft } from "@/workflows/application/drafting";
import {
	type EvaluatingInterview,
	evaluateInterview,
	INVITATION_MS,
	resolveEvaluatedCharge,
	type Saving,
	type Scored,
} from "@/workflows/application/interview";
import { type ApplicationState, REMINDER_INTERVAL_MS } from "@/workflows/application/state";
import { CALL_IDS, newInterviewId } from "@/workflows/ids";

/**
 * The technical interview's phases. Once the assessment is evaluated and the candidate moves on, their
 * HEAD is packed for the call, Sonnet writes the plan, and they are invited and emailed, all for free:
 * the stage's charge is held only when they join (web/src/server/calls.ts). Once the probe finds the
 * interview over (probe.ts) it is evaluated, both its halves, and the charge settled, or cancelled with
 * neither half to judge, as when they never reached a question
 * (docs/interview/technical/evaluation.md).
 */

/**
 * The inviting-to-technical phase. With no repository in the archive, no plan kept after
 * MAX_ATTEMPTS, or none Claude could give, the candidate is not invited. Any other failure fails the
 * run as it failed.
 */
export async function inviteToTechnical(state: ApplicationState): Promise<void> {
	const invited = await prepareInterview(state.applicationId);

	/** Nothing to invite to: nobody to email. */
	if (invited === null) {
		state.record("interview-uninvited", {});
		return;
	}

	/** Invited before the email goes, so whatever arrives while it is sent finds them invited. */
	state.record("interview-invited", invited);
	await emailInvitation(state.applicationId);
}

/**
 * Packs the repository's HEAD, writes the plan and saves the interview: its id and when its
 * invitation runs out, or null when there is nothing to invite to.
 */
async function prepareInterview(applicationId: ApplicationId): Promise<{
	/** The interview invited to. */
	id: InterviewId;
	/** When to look at it first, in ms since the epoch. */
	lookAt: number;
} | null> {
	/** The repository the call reads, without which there is nothing to ask about. */
	const archived = await archiveHead(applicationId);
	if (!archived) return null;

	/** The plan, under the id the interview is saved with. */
	const applicant = await loadApplication(applicationId);
	const interviewId = newInterviewId();
	const written = await writePlan(applicant, interviewId);
	if (written === null) return null;

	/** The invitation, open for INVITATION_MS. */
	// The workflow's clock, which replays the same.
	const invitedAt = Date.now();
	await saveInterview({
		id: interviewId,
		applicationId,
		kind: "technical",
		plan: written.key,
		invitedAt,
		expiresAt: invitedAt + INVITATION_MS,
		sections: buildCallSections(written.plan, CALL_IDS),
	});

	/** Nothing can be due before the first reminder, unless something says to look. */
	return { id: interviewId, lookAt: invitedAt + REMINDER_INTERVAL_MS };
}

/**
 * Writes the interview's plan, in three steps:
 *
 *   1. read its sources, and keep the text Sonnet reads in the bucket;
 *   2. draft: ask Sonnet, and again with feedback while it breaks a rule (drafting.ts);
 *   3. keep the plan, and how it was made.
 *
 * Null when the archive holds no repository, or no attempt kept every rule.
 */
async function writePlan(
	applicant: Applicant,
	interviewId: InterviewId,
): Promise<{
	/** The plan's key in the bucket. */
	key: string;
	/** The plan. */
	plan: Plan;
} | null> {
	/** Step 1: what Sonnet reads, kept before it is sent. */
	const sources = await readTechnicalPlanSources(applicant);
	if (sources === null) return null;
	const request = storage.applications.interviews.technical.prompts.plan;
	const prompt = request.prompt(applicant.applicationId);
	await storeTechnicalPlanPrompt({
		prompt,
		schema: request.schema(applicant.applicationId),
		text: sources.message,
	});

	/** Step 2: the plan, or null once no attempt kept every rule. */
	const plan = await draft<Plan>(
		{
			applicant,
			prompt,
			request: (attempt) => request.attempt(applicant.applicationId, attempt),
			usage: PLAN_USAGE,
			ask: (args) =>
				askForTechnicalPlan({
					...args,
					interviewId,
					message: sources.message,
					files: sources.files,
				}),
			collect: (batchId) => collectTechnicalPlan({ batchId, files: sources.files }),
		},
		{ attempt: 1, feedback: null },
	);
	if (plan === null) return null;

	/** Step 3: the plan, and how it was made. */
	const key = storage.applications.interviews.technical.plan(applicant.applicationId);
	const stored: StoredPlan = {
		version: PLAN_VERSION,
		model: PLAN_MODEL,
		prompt,
		// The workflow's clock, which replays the same.
		createdAt: Date.now(),
		plan,
	};
	await storeTechnicalPlan({ key, plan: stored });
	return { key, plan };
}

/**
 * Emails the candidate their invitation. A send that fails for good is logged and the run goes on:
 * the invitation stands, and one email is not worth the application.
 */
async function emailInvitation(applicationId: ApplicationId): Promise<void> {
	const sent = await safe(sendInterviewInvitation({ applicationId, kind: "technical" }));
	if (sent.errored()) log.warn("Could not email the candidate", { error: sent.error() });
}

/** What a finished technical evaluation has to save: the evidence, and what Clef answered about it. */
type JudgedTechnical = {
	/** The interview, the application's evidence of it. */
	read: ReadTechnical;
	/** Why its evaluation was skipped; null when it was not. */
	skipped: TechnicalSkipReason | null;
	/** What Clef answered about each half; null when neither was asked. */
	judgement: TechnicalJudgement | null;
};

/**
 * Reads what the technical interview left and asks Clef about each half it can judge, or says why there
 * is nothing to ask.
 */
async function judgeEndedTechnical(applicationId: ApplicationId): Promise<JudgedTechnical> {
	const read = await readTechnicalEvidence(applicationId);
	const skipped = findSkipReason(read.evidence);
	if (skipped !== null) return { read, skipped, judgement: null };
	const judgement = await judgeTechnical({ applicationId, evidence: read.evidence });
	return { read, skipped, judgement };
}

/**
 * The report: why it was skipped, or both halves' answers in one, as their questions' ids never meet, and
 * what each half was sent; and how the interview went either way:
 *
 *   both halves judged               → answers { understanding, …, correctness, … }, prompts { review, coding }
 *   left before the coding question  → answers { understanding, … }, prompts { review, coding: null }
 *   skipped                          → answers {}, prompts { review: null, coding: null }
 */
function buildTechnicalReport(
	judged: JudgedTechnical,
	interview: EvaluatingInterview,
): TechnicalReport {
	const summary = buildSummary(judged.read.evidence, interview.reason);
	const judgement = judged.judgement;
	if (judgement === null)
		return {
			skipped: judged.skipped,
			summary,
			answers: {},
			prompts: { review: null, coding: null },
		};
	return {
		skipped: judged.skipped,
		summary,
		answers: { ...judgement.review.answers, ...judgement.coding.answers },
		prompts: { review: judgement.review.prompt, coding: judgement.coding.prompt },
	};
}

/**
 * What Clef's answers about both halves score, 50 each (scoring/technical.ts), and what asking cost, a
 * request per half asked; null when neither was.
 */
function scoreTechnicalJudgement(judgement: TechnicalJudgement | null): Scored | null {
	if (judgement === null) return null;
	return {
		version: SCORE_VERSION,
		score: scoreTechnical({ ...judgement.review.answers, ...judgement.coding.answers }),
		requests: [
			...spentOn("technical-evaluation", judgement.review),
			...spentOn("technical-evaluation", judgement.coding),
		],
	};
}

/**
 * Saves the technical interview's report, then resolves its charge (`resolveEvaluatedCharge`), so a
 * charge settled always has a report behind it.
 */
async function saveTechnicalEvaluation({
	applicationId,
	interview,
	judged,
}: Saving<JudgedTechnical>): Promise<InterviewRest> {
	// The workflow's clock, which replays the same.
	const now = Date.now();
	await saveInterviewEvaluation({
		interviewId: interview.id,
		version: EVALUATION_VERSION,
		report: buildTechnicalReport(judged, interview),
		createdAt: now,
	});
	return await resolveEvaluatedCharge({
		applicationId,
		stage: "technical",
		interview,
		scored: scoreTechnicalJudgement(judged.judgement),
		now,
	});
}

/** The evaluating sub-phase, of the technical interview (`evaluateInterview` in interview.ts). */
export async function evaluateTechnical(state: ApplicationState): Promise<void> {
	await evaluateInterview(state, { judge: judgeEndedTechnical, save: saveTechnicalEvaluation });
}
