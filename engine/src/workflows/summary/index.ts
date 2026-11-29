/**
 * The summary workflow: writes one of an application's summaries for the recruiter, of one subject (a
 * source analysis read, the assessment, or an interview), from what that stage left in D1.
 *
 * The application workflow starts it as a child the moment a stage's results are recorded, and goes on
 * without waiting for it (workflows/application/summary.ts). In production a summary's request goes in
 * a batch, answered in minutes to a day, or expired and asked again (activities.ts, BATCH; drafting.ts),
 * which the candidate's own run must not wait on: the job hears of them, and moves them on, at once. It
 * outlives the run that started it, which may continue as new or be terminated meanwhile. That run names
 * it, one id per application and subject (summaryWorkflowId).
 *
 * Every subject's summary is written the same way (`writeSummary`); each subject only names what is its
 * own (WRITE_BY_SUBJECT): where its request is kept, how its usage is recorded, and its activities to
 * read, ask and collect. A summary that cannot be written is logged, and the run ends: nothing waits on
 * it.
 */
import { log } from "@temporalio/workflow";
import {
	type ApplicationId,
	type ClaudeBatchId,
	type ClaudeRequestKeys,
	safe,
	storage,
} from "@xhire/common";
import type { Summary } from "@xhire/db/schemas";

import type { SummaryAsking } from "@/activities/summary";
import type { Asked, AttemptUsage, CheckedAnswer } from "@/shared/attempts";
import type { JobBrief } from "@/shared/job";
import { renderAssessmentSummaryMessage } from "@/summary/assessment";
import { renderCvSummaryMessage } from "@/summary/cv";
import { renderGithubSummaryMessage } from "@/summary/github";
import { renderLinkedinSummaryMessage } from "@/summary/linkedin";
import { renderScreeningSummaryMessage } from "@/summary/screening";
import { SUMMARY_MODEL, type SummaryAnswer } from "@/summary/shared";
import { renderTechnicalSummaryMessage } from "@/summary/technical";
import {
	askForAssessmentSummary,
	askForCvSummary,
	askForGithubSummary,
	askForLinkedinSummary,
	askForScreeningSummary,
	askForTechnicalSummary,
	collectAssessmentSummary,
	collectCvSummary,
	collectGithubSummary,
	collectLinkedinSummary,
	collectScreeningSummary,
	collectTechnicalSummary,
	loadApplication,
	readAssessmentSummarySources,
	readCvSummarySources,
	readGithubSummarySources,
	readLinkedinSummarySources,
	readScreeningSummarySources,
	readTechnicalSummarySources,
	saveSummary,
	storeSummaryPrompt,
} from "@/workflows/application/activities";
import { draftAnswer } from "@/workflows/application/drafting";

/** The workflow's type: the name the engine registers it under (workflows/index.ts). */
export const SUMMARY_WORKFLOW = "summary";

/** What a summary is of: cv, linkedin, github, assessment, screening or technical. */
export type SummarySubject = Summary["subject"];

/** What a run starts with: the application, and what of it to summarise. */
export type SummaryArgs = {
	/** The application it summarises. */
	applicationId: ApplicationId;
	/** What of it it summarises. */
	subject: SummarySubject;
};

/**
 * The workflow itself: writes the subject's summary, then ends, completed whatever came of it, as a
 * failure is logged for us and nothing else waits on it:
 *   cv, Clef read a CV                    → the CV's summary saved
 *   cv, Clef read no CV                   → nothing saved
 *   screening, D1 down for good           → "Could not write a summary" logged, nothing saved
 */
export async function summary({ applicationId, subject }: SummaryArgs): Promise<void> {
	const written = await safe(WRITE_BY_SUBJECT[subject](applicationId));
	if (written.errored())
		log.error("Could not write a summary", { applicationId, subject, error: written.error() });
}

/** What writing one subject's summary takes: what it is of, where it is kept, and its activities. */
type SummaryWriting<Sources> = {
	/** The application it summarises. */
	applicationId: ApplicationId;
	/** What it summarises. */
	subject: SummarySubject;
	/** Where its request is kept: …/prompts/summary/cv. */
	keys: ClaudeRequestKeys;
	/** What each request is recorded as, besides the model. */
	usage: Pick<AttemptUsage, "phase" | "task">;
	/** Reads what the message is written from; null when Clef read nothing to summarise. */
	read: (applicationId: ApplicationId) => Promise<Sources | null>;
	/** Renders the message Haiku reads, for the job. */
	render: (job: JobBrief, sources: Sources) => string;
	/** Asks Haiku, with the subject's instructions and schema. */
	ask: (asking: SummaryAsking) => Promise<Asked<SummaryAnswer>>;
	/** Collects a batched answer. */
	collect: (batchId: ClaudeBatchId) => Promise<CheckedAnswer<SummaryAnswer>>;
};

/**
 * Writes a subject's summary, in three steps:
 *
 *   1. read its sources and the job, render the message Haiku reads from them, and keep it in the bucket;
 *   2. draft: ask Haiku, and again with feedback while it breaks a rule (drafting.ts);
 *   3. save it, with Haiku's whole answer beside what it read.
 *
 * Nothing is saved when Clef read nothing to summarise, or no answer kept every rule.
 */
async function writeSummary<Sources>({
	applicationId,
	subject,
	keys,
	usage,
	read,
	render,
	ask,
	collect,
}: SummaryWriting<Sources>): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await read(applicationId);
	if (sources === null) return;
	const applicant = await loadApplication(applicationId);
	const message = render(applicant.brief, sources);
	const promptKey = keys.prompt(applicationId);
	await storeSummaryPrompt({ promptKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, ...usage },
		ask: ({ number: attempt, feedback }) =>
			ask({
				applicationId,
				message,
				feedback,
				requestKey: keys.attempt(applicationId, attempt),
				schemaKey: keys.schema(applicationId),
			}),
		collect,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject,
		answer,
		answerKey: keys.answer(applicationId),
		createdAt: Date.now(),
	});
}

/**
 * How each subject's summary is written, by the subject: where its request is kept, the phase and task
 * its usage is recorded under, and its activities. Each writes nothing when Clef read nothing of it: no
 * CV, no LinkedIn, no repository picked, no submission, no interview, or neither half of the technical
 * one, whose summary is both halves in one.
 */
const WRITE_BY_SUBJECT: Record<SummarySubject, (applicationId: ApplicationId) => Promise<void>> = {
	cv: (applicationId) =>
		writeSummary({
			applicationId,
			subject: "cv",
			keys: storage.applications.analysis.prompts.summary.cv,
			usage: { phase: "analysis", task: "cv-summary" },
			read: readCvSummarySources,
			render: renderCvSummaryMessage,
			ask: askForCvSummary,
			collect: collectCvSummary,
		}),
	linkedin: (applicationId) =>
		writeSummary({
			applicationId,
			subject: "linkedin",
			keys: storage.applications.analysis.prompts.summary.linkedin,
			usage: { phase: "analysis", task: "linkedin-summary" },
			read: readLinkedinSummarySources,
			render: renderLinkedinSummaryMessage,
			ask: askForLinkedinSummary,
			collect: collectLinkedinSummary,
		}),
	github: (applicationId) =>
		writeSummary({
			applicationId,
			subject: "github",
			keys: storage.applications.analysis.prompts.summary.github,
			usage: { phase: "analysis", task: "github-summary" },
			read: readGithubSummarySources,
			render: renderGithubSummaryMessage,
			ask: askForGithubSummary,
			collect: collectGithubSummary,
		}),
	assessment: (applicationId) =>
		writeSummary({
			applicationId,
			subject: "assessment",
			keys: storage.applications.assessment.prompts.summary,
			usage: { phase: "assessment", task: "assessment-summary" },
			read: readAssessmentSummarySources,
			render: renderAssessmentSummaryMessage,
			ask: askForAssessmentSummary,
			collect: collectAssessmentSummary,
		}),
	screening: (applicationId) =>
		writeSummary({
			applicationId,
			subject: "screening",
			keys: storage.applications.interviews.screening.prompts.summary,
			usage: { phase: "interview", task: "screening-summary" },
			read: readScreeningSummarySources,
			render: renderScreeningSummaryMessage,
			ask: askForScreeningSummary,
			collect: collectScreeningSummary,
		}),
	technical: (applicationId) =>
		writeSummary({
			applicationId,
			subject: "technical",
			keys: storage.applications.interviews.technical.prompts.summary,
			usage: { phase: "interview", task: "technical-summary" },
			read: readTechnicalSummarySources,
			render: renderTechnicalSummaryMessage,
			ask: askForTechnicalSummary,
			collect: collectTechnicalSummary,
		}),
};
