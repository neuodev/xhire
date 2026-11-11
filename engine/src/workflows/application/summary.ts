/**
 * Writing a stage's summaries for the recruiter, as that stage's summarizing sub-phase. In production a
 * summary's request goes in a batch, answered in minutes to a few hours, which the run waits for with no
 * timer and no worker slot (activities.ts, BATCH). A summary that cannot be written is logged, and the
 * candidate moves on without it.
 */
import { log } from "@temporalio/workflow";
import { type ApplicationId, safe, storage } from "@xhire/common";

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
	storeAssessmentSummaryPrompt,
	storeCvSummaryPrompt,
	storeGithubSummaryPrompt,
	storeLinkedinSummaryPrompt,
	storeScreeningSummaryPrompt,
	storeTechnicalSummaryPrompt,
} from "@/workflows/application/activities";
import { draftAnswer } from "@/workflows/application/drafting";
import type { ApplicationState } from "@/workflows/application/state";

/** Where analysis keeps what each source's summary sent Haiku. */
const SOURCE_SUMMARY_FILES = storage.applications.analysis.prompts.summary;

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

/**
 * Writes the CV's summary, in three steps:
 *
 *   1. read its sources and the job, render the message Haiku reads from them, and keep it in the bucket;
 *   2. draft: ask Haiku, and again with feedback while it breaks a rule (drafting.ts);
 *   3. save it, with Haiku's whole answer beside what it read.
 *
 * Nothing is saved when Clef read no CV, or no answer kept every rule.
 */
async function writeCvSummary(applicationId: ApplicationId): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await readCvSummarySources(applicationId);
	if (sources === null) return;
	const applicant = await loadApplication(applicationId);
	const message = renderCvSummaryMessage(applicant.brief, sources);
	const cvSummaryFiles = SOURCE_SUMMARY_FILES.cv;
	const promptKey = cvSummaryFiles.prompt(applicationId);
	const schemaKey = cvSummaryFiles.schema(applicationId);
	await storeCvSummaryPrompt({ promptKey, schemaKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, phase: "analysis", task: "cv-summary" },
		ask: ({ number: attempt, feedback }) =>
			askForCvSummary({
				applicationId,
				message,
				feedback,
				requestKey: cvSummaryFiles.attempt(applicationId, attempt),
			}),
		collect: collectCvSummary,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject: "cv",
		answer,
		answerKey: cvSummaryFiles.answer(applicationId),
		createdAt: Date.now(),
	});
}

/**
 * Writes the LinkedIn's summary, in the CV's three steps (`writeCvSummary`). Nothing is saved when Clef
 * read no LinkedIn, or no answer kept every rule.
 */
async function writeLinkedinSummary(applicationId: ApplicationId): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await readLinkedinSummarySources(applicationId);
	if (sources === null) return;
	const applicant = await loadApplication(applicationId);
	const message = renderLinkedinSummaryMessage(applicant.brief, sources);
	const linkedinSummaryFiles = SOURCE_SUMMARY_FILES.linkedin;
	const promptKey = linkedinSummaryFiles.prompt(applicationId);
	const schemaKey = linkedinSummaryFiles.schema(applicationId);
	await storeLinkedinSummaryPrompt({ promptKey, schemaKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, phase: "analysis", task: "linkedin-summary" },
		ask: ({ number: attempt, feedback }) =>
			askForLinkedinSummary({
				applicationId,
				message,
				feedback,
				requestKey: linkedinSummaryFiles.attempt(applicationId, attempt),
			}),
		collect: collectLinkedinSummary,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject: "linkedin",
		answer,
		answerKey: linkedinSummaryFiles.answer(applicationId),
		createdAt: Date.now(),
	});
}

/**
 * Writes the GitHub's summary, in the CV's three steps (`writeCvSummary`). Nothing is saved when Clef
 * picked from no repository, or no answer kept every rule.
 */
async function writeGithubSummary(applicationId: ApplicationId): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await readGithubSummarySources(applicationId);
	if (sources === null) return;
	const applicant = await loadApplication(applicationId);
	const message = renderGithubSummaryMessage(applicant.brief, sources);
	const githubSummaryFiles = SOURCE_SUMMARY_FILES.github;
	const promptKey = githubSummaryFiles.prompt(applicationId);
	const schemaKey = githubSummaryFiles.schema(applicationId);
	await storeGithubSummaryPrompt({ promptKey, schemaKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, phase: "analysis", task: "github-summary" },
		ask: ({ number: attempt, feedback }) =>
			askForGithubSummary({
				applicationId,
				message,
				feedback,
				requestKey: githubSummaryFiles.attempt(applicationId, attempt),
			}),
		collect: collectGithubSummary,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject: "github",
		answer,
		answerKey: githubSummaryFiles.answer(applicationId),
		createdAt: Date.now(),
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

/**
 * Writes the assessment's summary, in the CV's three steps (`writeCvSummary`). Nothing is saved when
 * Clef read no submission, or no answer kept every rule.
 */
async function writeAssessmentSummary(applicationId: ApplicationId): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await readAssessmentSummarySources(applicationId);
	if (sources === null) return;
	const applicant = await loadApplication(applicationId);
	const message = renderAssessmentSummaryMessage(applicant.brief, sources);
	const assessmentSummaryFiles = storage.applications.assessment.prompts.summary;
	const promptKey = assessmentSummaryFiles.prompt(applicationId);
	const schemaKey = assessmentSummaryFiles.schema(applicationId);
	await storeAssessmentSummaryPrompt({ promptKey, schemaKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, phase: "assessment", task: "assessment-summary" },
		ask: ({ number: attempt, feedback }) =>
			askForAssessmentSummary({
				applicationId,
				message,
				feedback,
				requestKey: assessmentSummaryFiles.attempt(applicationId, attempt),
			}),
		collect: collectAssessmentSummary,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject: "assessment",
		answer,
		answerKey: assessmentSummaryFiles.answer(applicationId),
		createdAt: Date.now(),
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

/**
 * Writes the screening interview's summary, in the CV's three steps (`writeCvSummary`). Nothing is
 * saved when Clef read no interview, or no answer kept every rule.
 */
async function writeScreeningSummary(applicationId: ApplicationId): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await readScreeningSummarySources(applicationId);
	if (sources === null) return;
	const applicant = await loadApplication(applicationId);
	const message = renderScreeningSummaryMessage(applicant.brief, sources);
	const screeningSummaryFiles = storage.applications.interviews.screening.prompts.summary;
	const promptKey = screeningSummaryFiles.prompt(applicationId);
	const schemaKey = screeningSummaryFiles.schema(applicationId);
	await storeScreeningSummaryPrompt({ promptKey, schemaKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, phase: "interview", task: "screening-summary" },
		ask: ({ number: attempt, feedback }) =>
			askForScreeningSummary({
				applicationId,
				message,
				feedback,
				requestKey: screeningSummaryFiles.attempt(applicationId, attempt),
			}),
		collect: collectScreeningSummary,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject: "screening",
		answer,
		answerKey: screeningSummaryFiles.answer(applicationId),
		createdAt: Date.now(),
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

/**
 * Writes the technical interview's summary, both halves in one, in the CV's three steps
 * (`writeCvSummary`). Nothing is saved when Clef read neither half, or no answer kept every rule.
 */
async function writeTechnicalSummary(applicationId: ApplicationId): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await readTechnicalSummarySources(applicationId);
	if (sources === null) return;
	const applicant = await loadApplication(applicationId);
	const message = renderTechnicalSummaryMessage(applicant.brief, sources);
	const technicalSummaryFiles = storage.applications.interviews.technical.prompts.summary;
	const promptKey = technicalSummaryFiles.prompt(applicationId);
	const schemaKey = technicalSummaryFiles.schema(applicationId);
	await storeTechnicalSummaryPrompt({ promptKey, schemaKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, phase: "interview", task: "technical-summary" },
		ask: ({ number: attempt, feedback }) =>
			askForTechnicalSummary({
				applicationId,
				message,
				feedback,
				requestKey: technicalSummaryFiles.attempt(applicationId, attempt),
			}),
		collect: collectTechnicalSummary,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject: "technical",
		answer,
		answerKey: technicalSummaryFiles.answer(applicationId),
		createdAt: Date.now(),
	});
}
