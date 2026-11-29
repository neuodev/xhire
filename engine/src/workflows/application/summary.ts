/**
 * Writing a stage's summaries for the recruiter, as that stage's summarizing sub-phase. In production a
 * summary's request goes in a batch, answered in minutes to a few hours, which the run waits for with no
 * timer and no worker slot (activities.ts, BATCH). A summary that cannot be written is logged, and the
 * candidate moves on without it.
 *
 * Every stage's summary is written the same way (`writeSummary`); each stage only names what is its own:
 * where its request is kept, how its usage is recorded, and its activities to read, ask and collect.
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
import type { ApplicationState } from "@/workflows/application/state";

/** What writing one stage's summary takes: what it is of, where it is kept, and the stage's activities. */
type SummaryWriting<Sources> = {
	/** The application it summarises. */
	applicationId: ApplicationId;
	/** What it summarises. */
	subject: Summary["subject"];
	/** Where its request is kept: …/prompts/summary/cv. */
	keys: ClaudeRequestKeys;
	/** What each request is recorded as, besides the model. */
	usage: Pick<AttemptUsage, "phase" | "task">;
	/** Reads what the message is written from; null when Clef read nothing to summarise. */
	read: (applicationId: ApplicationId) => Promise<Sources | null>;
	/** Renders the message Haiku reads, for the job. */
	render: (job: JobBrief, sources: Sources) => string;
	/** Asks Haiku, with the stage's instructions and schema. */
	ask: (asking: SummaryAsking) => Promise<Asked<SummaryAnswer>>;
	/** Collects a batched answer. */
	collect: (batchId: ClaudeBatchId) => Promise<CheckedAnswer<SummaryAnswer>>;
};

/**
 * Writes a stage's summary, in three steps:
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
 * The summarizing sub-phase of analysis: writes each source's summary, side by side, then rests where
 * the score said.
 */
export async function summarizeAnalysis(state: ApplicationState): Promise<void> {
	const applicationId = state.applicationId;
	const outcomes = await Promise.allSettled([
		writeCvSummary(applicationId),
		writeLinkedinSummary(applicationId),
		writeGithubSummary(applicationId),
	]);
	for (const outcome of outcomes)
		if (outcome.status === "rejected")
			log.error("Could not write a summary", { applicationId, error: outcome.reason });
	state.record("analysis-summarized", {});
}

/** Writes the CV's summary; nothing when Clef read no CV. */
function writeCvSummary(applicationId: ApplicationId): Promise<void> {
	return writeSummary({
		applicationId,
		subject: "cv",
		keys: storage.applications.analysis.prompts.summary.cv,
		usage: { phase: "analysis", task: "cv-summary" },
		read: readCvSummarySources,
		render: renderCvSummaryMessage,
		ask: askForCvSummary,
		collect: collectCvSummary,
	});
}

/** Writes the LinkedIn's summary; nothing when Clef read no LinkedIn. */
function writeLinkedinSummary(applicationId: ApplicationId): Promise<void> {
	return writeSummary({
		applicationId,
		subject: "linkedin",
		keys: storage.applications.analysis.prompts.summary.linkedin,
		usage: { phase: "analysis", task: "linkedin-summary" },
		read: readLinkedinSummarySources,
		render: renderLinkedinSummaryMessage,
		ask: askForLinkedinSummary,
		collect: collectLinkedinSummary,
	});
}

/** Writes the GitHub's summary; nothing when Clef picked from no repository. */
function writeGithubSummary(applicationId: ApplicationId): Promise<void> {
	return writeSummary({
		applicationId,
		subject: "github",
		keys: storage.applications.analysis.prompts.summary.github,
		usage: { phase: "analysis", task: "github-summary" },
		read: readGithubSummarySources,
		render: renderGithubSummaryMessage,
		ask: askForGithubSummary,
		collect: collectGithubSummary,
	});
}

/** The summarizing sub-phase of the assessment: writes its summary, then rests at evaluated. */
export async function summarizeAssessment(state: ApplicationState): Promise<void> {
	const applicationId = state.applicationId;
	const written = await safe(writeAssessmentSummary(applicationId));
	if (written.errored())
		log.error("Could not write a summary", { applicationId, error: written.error() });
	state.record("assessment-summarized", {});
}

/** Writes the assessment's summary; nothing when Clef read no submission. */
function writeAssessmentSummary(applicationId: ApplicationId): Promise<void> {
	return writeSummary({
		applicationId,
		subject: "assessment",
		keys: storage.applications.assessment.prompts.summary,
		usage: { phase: "assessment", task: "assessment-summary" },
		read: readAssessmentSummarySources,
		render: renderAssessmentSummaryMessage,
		ask: askForAssessmentSummary,
		collect: collectAssessmentSummary,
	});
}

/** The summarizing sub-phase of the screening interview: writes its summary, then builds its video. */
export async function summarizeScreening(state: ApplicationState): Promise<void> {
	const applicationId = state.applicationId;
	const written = await safe(writeScreeningSummary(applicationId));
	if (written.errored())
		log.error("Could not write a summary", { applicationId, error: written.error() });
	state.record("interview-summarized", {});
}

/** Writes the screening interview's summary; nothing when Clef read no interview. */
function writeScreeningSummary(applicationId: ApplicationId): Promise<void> {
	return writeSummary({
		applicationId,
		subject: "screening",
		keys: storage.applications.interviews.screening.prompts.summary,
		usage: { phase: "interview", task: "screening-summary" },
		read: readScreeningSummarySources,
		render: renderScreeningSummaryMessage,
		ask: askForScreeningSummary,
		collect: collectScreeningSummary,
	});
}

/** The summarizing sub-phase of the technical interview: writes its summary, then builds its video. */
export async function summarizeTechnical(state: ApplicationState): Promise<void> {
	const applicationId = state.applicationId;
	const written = await safe(writeTechnicalSummary(applicationId));
	if (written.errored())
		log.error("Could not write a summary", { applicationId, error: written.error() });
	state.record("interview-summarized", {});
}

/** Writes the technical interview's summary, both halves in one; nothing when Clef read neither half. */
function writeTechnicalSummary(applicationId: ApplicationId): Promise<void> {
	return writeSummary({
		applicationId,
		subject: "technical",
		keys: storage.applications.interviews.technical.prompts.summary,
		usage: { phase: "interview", task: "technical-summary" },
		read: readTechnicalSummarySources,
		render: renderTechnicalSummaryMessage,
		ask: askForTechnicalSummary,
		collect: collectTechnicalSummary,
	});
}
