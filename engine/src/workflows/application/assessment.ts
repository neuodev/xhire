/**
 * The assessment's phases. The assessment is assigned and the candidate emailed, with no charge
 * held, then reminded on the workflow's durable timers: to start it until they open it, then to
 * submit it, at most MAX_REMINDERS each, before the submission is marked dormant (state.ts). Once
 * a submission is accepted, the candidate is emailed its receipt and the repository is archived, all
 * for free. It then waits for the job to release it, when the stage's charge is held, the submission
 * evaluated, the charge settled, and its summary started in a workflow of its own (summary.ts).
 */
import { log } from "@temporalio/workflow";
import { type ApplicationId, safe, type TransactionId } from "@xhire/common";
import type { AssessmentReport } from "@xhire/db/schemas";
import type { AssessmentEmail } from "@/activities/assessment";
import { type AnalyzedSource, spentOn } from "@/analysis/analyzed";
import { VERSION } from "@/assessment/criteria";
import type { Submission } from "@/assessment/submission";
import { conventionalCommits } from "@/github/measures";
import { VERSION as SCORE_VERSION, scoreAssessment } from "@/scoring/assessment";
import {
	archiveHead,
	archiveIssuesAndPulls,
	archiveRepository,
	assignAssessment,
	cancelCharge,
	holdCharge,
	judgeSubmission,
	loadApplication,
	markAssessmentDormant,
	readSubmission,
	recordUsage,
	saveEvaluation,
	saveScore,
	sendAssessmentEmail,
	settleCharge,
} from "@/workflows/application/activities";
import { withinLimits } from "@/workflows/application/github";
import type { ApplicationState } from "@/workflows/application/state";
import { startSummary } from "@/workflows/application/summary";
import { usageRows } from "@/workflows/application/usage";
import { newTxId } from "@/workflows/ids";

/** The inviting-to-assessment phase: assigns the assessment and emails the invitation. */
export async function inviteToAssessment(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	// The workflow's clock, which replays the same.
	const assignedAt = await assignAssessment({ applicationId, assignedAt: Date.now() });
	// Invited before the email goes, so an opening or a submission while it is sent is kept.
	state.record("assessment-invited", { assignedAt });
	await emailCandidate(state, { template: "assessment-invitation" });
}

/** The reminding phase: emails the reminder due, of the type the assessment is on. */
export async function remindOfAssessment(state: ApplicationState): Promise<void> {
	const { type } = invitedAssessment(state);
	await emailCandidate(state, { template: "assessment-reminder", type });
	state.record("assessment-reminded", { type });
}

/** The marking-dormant phase: the reminders went unanswered, so the assessment is dormant. */
export async function giveUpOnAssessment(state: ApplicationState): Promise<void> {
	const { type } = invitedAssessment(state);
	// The workflow's clock, which replays the same.
	await markAssessmentDormant({ applicationId: state.applicationId, dormantAt: Date.now(), type });
	state.record("assessment-lapsed", { type });
}

/**
 * The holding-assessment-charge phase: the job released the submission, so its price is held. A stage
 * filled since it was released sends the submission back to wait, unpaid, and credit that falls short
 * fails the run. The charge's id comes from the workflow's uuid4, which replays the same, so a retried
 * hold finds the charge it made.
 */
export async function holdAssessmentCharge(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	const charge = await holdCharge({ id: newTxId(), applicationId, stage: "assessment" });
	if (charge === null) return state.record("assessment-refused", {});
	state.record("assessment-charged", { chargeId: charge.id });
}

/**
 * The pulling phase: emails the candidate their receipt, then pulls the submitted repository into our
 * archive with its HEAD packed for recruiters (archiveCode), and its issues and pull requests, side by
 * side, waiting out GitHub's rate limit (github.ts, `withinLimits`). An archive that fails for good,
 * such as of a repository gone private, is logged and the run goes on.
 */
export async function pullAssessment(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	await emailCandidate(state, { template: "assessment-submission" });
	const archived = await Promise.allSettled([
		archiveCode(applicationId),
		withinLimits(() => archiveIssuesAndPulls(applicationId)),
	]);
	for (const result of archived)
		if (result.status === "rejected")
			log.warn("Could not archive the repository", { applicationId, error: result.reason });
	state.record("assessment-pulled", {});
}

/**
 * Archives the submitted repository as a bundle, then packs its HEAD out of that bundle, each its own
 * activity, so a retry of one never repeats the other's write. An archive holding no repository (an
 * empty one) has no HEAD to pack, which is logged: recruiters then see it missing, and the technical
 * interview, which packs it again, invites no one to it.
 */
async function archiveCode(applicationId: ApplicationId): Promise<void> {
	await archiveRepository(applicationId);
	const packed = await archiveHead(applicationId);
	if (!packed) log.warn("The archive holds no repository to pack the HEAD of", { applicationId });
}

/**
 * The evaluating-assessment phase: evaluates the submission, settles its charge, then starts its
 * summary, which the run goes on without (summary.ts). One with nothing read is reported unreadable
 * and its charge cancelled, its summary started all the same, to find nothing to write; a failure
 * cancels the charge too, then fails the run as the evaluation did.
 */
export async function evaluateAssessment(state: ApplicationState): Promise<void> {
	const chargeId = evaluatingCharge(state);
	const evaluated = await safe(evaluate(state.applicationId));
	if (evaluated.errored()) {
		await cancelCharge(chargeId);
		throw evaluated.error();
	}
	if (evaluated.unwrap().skipped === null) await settleCharge(chargeId);
	else await cancelCharge(chargeId);
	await startSummary({ applicationId: state.applicationId, subject: "assessment" });
	state.record("assessment-evaluated", {});
}

/** A submission whose archive holds no repository: nothing read, nothing asked. */
const UNREADABLE: AnalyzedSource<AssessmentReport> = {
	report: { skipped: "unreadable", rubric: [], summary: null, answers: {}, prompt: null },
	requests: [],
};

/**
 * Saves the submission's score. One with nothing read is never scored: there is nothing to score, and
 * it says nothing of the candidate.
 */
async function saveSubmissionScore({
	applicationId,
	report,
	createdAt,
}: {
	applicationId: ApplicationId;
	report: AssessmentReport;
	createdAt: number;
}): Promise<void> {
	if (report.skipped !== null) return;
	await saveScore({
		applicationId,
		stage: "assessment",
		version: SCORE_VERSION,
		...scoreAssessment(report),
		flags: [],
		createdAt,
	});
}

/**
 * Reads the submission from its archive and asks Clef about it, then saves the report and its score,
 * and records what the request cost. Gives the report.
 */
async function evaluate(applicationId: ApplicationId): Promise<AssessmentReport> {
	const [applicant, submission] = await Promise.all([
		loadApplication(applicationId),
		readSubmission(applicationId),
	]);
	const { report, requests } =
		submission === null ? UNREADABLE : await judge(applicationId, submission);
	// The workflow's clock, which replays the same.
	const now = Date.now();
	await Promise.all([
		saveEvaluation({ applicationId, version: VERSION, report, createdAt: now }),
		saveSubmissionScore({ applicationId, report, createdAt: now }),
		recordUsage(usageRows({ applicant, phase: "assessment", requests, now })),
	]);
	return report;
}

/**
 * Asks Clef about the submission, and reports its answers beside what our code measured. The
 * commits' format is of the latest commits Clef reads, at most MAX_COMMITS.
 */
async function judge(
	applicationId: ApplicationId,
	submission: Submission,
): Promise<AnalyzedSource<AssessmentReport>> {
	const judgement = await judgeSubmission({ applicationId, submission });
	const { files, commits, pullRequests, issues } = submission;
	const report: AssessmentReport = {
		skipped: null,
		rubric: submission.rubric,
		summary: {
			tree: submission.summary,
			files: { read: files.read.length, unread: files.unread },
			commits: { total: commits.total, conventional: conventionalCommits(commits.latest) },
			pullRequests: { total: pullRequests.total, merged: pullRequests.mergedCount },
			issues: { total: issues.total, closed: issues.closedCount },
		},
		answers: judgement.answers,
		prompt: judgement.prompt,
	};
	return { report, requests: spentOn("assessment", judgement) };
}

/**
 * Emails the candidate about the assessment. A send that fails for good, such as to a candidate
 * with no name or email, is logged and the run goes on: one email is not worth the application.
 */
async function emailCandidate(state: ApplicationState, email: AssessmentEmail): Promise<void> {
	const { applicationId } = state;
	const sent = await safe(sendAssessmentEmail({ applicationId, email }));
	if (sent.errored()) log.warn("Could not email the candidate", { email, error: sent.error() });
}

/** The assessment the candidate is invited to; a phase that runs without one is a bug. */
function invitedAssessment(state: ApplicationState) {
	const { assessment } = state;
	if (assessment?.status !== "invited") throw new Error("No assessment is invited");
	return assessment;
}

/** The charge held for the submission to evaluate; a phase that runs without one is a bug. */
function evaluatingCharge(state: ApplicationState): TransactionId {
	const { assessment } = state;
	if (assessment?.status !== "evaluating") throw new Error("No assessment is evaluating");
	return assessment.chargeId;
}
