import { ApplicationFailure } from "@temporalio/activity";
import { type ApplicationId, type InterviewId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { loadApplication } from "@/activities/application";
import { readAnalyzed, readCvText } from "@/activities/interview";
import { getObject } from "@/clients/r2";
import { renderScreeningQuestions } from "@/interview/screening/questions";
import { renderScreeningState, type ScreeningEvidence } from "@/interview/screening/state";
import { readTranscript } from "@/interview/screening/transcript";
import { type Judgement, judge } from "@/shared/judge";
import { promptKey } from "@/shared/prompts";

/**
 * Evaluating a screening interview: reading what it left, and asking Clef about it. Only
 * engine/scripts/screening.ts runs these yet, over real transcripts, to read before anything is wired
 * (docs/interview/screening/evaluation.md). They read and keep only, so a retry reads and asks again.
 */

/** An interview's evidence, and the interview it is of. */
export type ReadScreening = { interviewId: InterviewId; evidence: ScreeningEvidence };

/**
 * The transcript of each of the interview's sessions, in the order they opened. A session with no file, as
 * a call that crashed before it wrote one has, is null.
 */
async function readCalls(
	applicationId: ApplicationId,
	interviewId: InterviewId,
): Promise<(string[] | null)[]> {
	const sessions = await models.interviews.readSessions(interviewId);
	const folder = storage.calls.folder(applicationId, "screening");
	return Promise.all(
		sessions.map(async (session) => {
			const key = storage.calls.record({ folder, record: "transcript", room: session.roomSid });
			const bytes = await getObject(key);
			if (bytes === null) return null;
			return readTranscript(new TextDecoder().decode(bytes));
		}),
	);
}

/**
 * Everything the evaluation reads of the application's screening interview. An unknown application, or
 * one with no screening interview, fails without retry, as reading again finds nothing more.
 *
 *   3 sessions, the second's transcript gone → calls of the first and third, lost 1
 */
export async function readScreeningEvidence(applicationId: ApplicationId): Promise<ReadScreening> {
	const [interview, applicant] = await Promise.all([
		models.interviews.readByKind({ applicationId, kind: "screening" }),
		loadApplication(applicationId),
	]);
	if (interview === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId} has no screening interview`,
			"InterviewNotFound",
		);

	const [sections, notes, calls, cv, analyzed] = await Promise.all([
		models.interviews.readSections(interview.id),
		models.interviews.readNotes(interview.id),
		readCalls(applicationId, interview.id),
		readCvText(applicant.cv),
		readAnalyzed(applicationId),
	]);
	const kept = calls.filter((lines) => lines !== null);
	return {
		interviewId: interview.id,
		evidence: {
			brief: applicant.brief,
			cv,
			analyzed,
			sections,
			notes: notes.map((note) => note.text),
			calls: kept,
			lost: calls.length - kept.length,
		},
	};
}

/**
 * Asks Clef about the interview in one request (interview/screening/questions.ts), keeping what it was sent
 * under prompts/<application>/interviews/<interview>/evaluation.txt first, so a request it refuses is kept
 * as well as one it answers.
 */
export async function judgeScreening({
	applicationId,
	interviewId,
	evidence,
}: {
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** The interview. */
	interviewId: InterviewId;
	/** What it left. */
	evidence: ScreeningEvidence;
}): Promise<Judgement> {
	return judge({
		prompt: promptKey(applicationId, "interviews", interviewId, "evaluation"),
		state: renderScreeningState(evidence),
		questions: renderScreeningQuestions(evidence),
	});
}
