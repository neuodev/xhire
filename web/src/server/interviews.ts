import "server-only";

import {
	CallPlanSchema,
	type CallQuestion,
	type CallSection,
	INTERVIEW_END_REASONS,
	type InterviewProgress,
	interviewProgress,
	type QuestionStatus,
	sectionStatus,
} from "@xhire/common";
import {
	FINISHED_STATUSES,
	type InterviewQuestion,
	type InterviewSection,
	models,
} from "@xhire/db/worker";
import { z } from "zod";

import { bucket } from "@/server/bucket";
import { workflows } from "@/server/workflows";

/**
 * The operations our agent holds a screening interview by, as its MCP tools (mcp/tools/agent.ts):
 * reading the plan, marking each question as it goes, taking notes, and ending the interview.
 * The interview comes from the agent's token, never from the arguments, so the model cannot reach
 * another; each question it names is checked to be the interview's. Each mark returns the
 * interview's progress, which the agent passes on to the candidate's call.
 */

/** The interview the agent's token grants, and its application. */
export type InterviewScope = { applicationId: string; interviewId: string };

export const QuestionInput = z.strictObject({
	questionId: z.uuid().describe("The question's id, as get-plan gives it."),
});

export const FinishInput = QuestionInput.extend({
	status: z
		.enum(FINISHED_STATUSES)
		.describe(
			"done: the candidate answered it. skipped: you move on without it, as time is short or it could not be answered.",
		),
});

export const NoteInput = z.strictObject({
	text: z
		.string()
		.min(1)
		.describe("The note, in one or two sentences of English, for whoever judges the call."),
	questionId: z
		.uuid()
		.nullable()
		.describe("The question it is about, as get-plan gives it; null for the interview as a whole."),
});

export const EndInput = z.strictObject({
	reason: z
		.enum(INTERVIEW_END_REASONS)
		.describe(
			"covered: every question is done or skipped. out-of-time: the time ran out. candidate-asked: the candidate asked to stop. candidate-left: the candidate left and did not come back.",
		),
});

/** What each tool does, as the model reads it. */
export const DESCRIPTIONS = {
	plan: "Read the interview's plan as it stands: a brief on the job and the candidate, then each section in order, with its questions in order. Each question has its id, what to ask, follow-ups to dig in with, what a strong answer shows (never say it aloud), its minutes and priority (must, or if-time), and its status: pending, in-progress, done or skipped.",
	start:
		"Mark a question as being asked, just before you ask it. Returns the question's status and the interview's progress.",
	finish:
		"Mark the question you were on as done once the candidate has answered it, or as skipped when you move on without it. Do it before starting the next question. Returns the question's status and the interview's progress.",
	note: "Keep a short note for whoever judges the call: something the candidate said worth keeping, a claim to weigh, a moment that stood out. Never tell the candidate.",
	end: "End the interview, once you have closed the call with the candidate, saying why it ended. Call it once.",
};

/** A question as the agent holds it: D1's id and status, the plan's words. */
type PlannedQuestion = Pick<InterviewQuestion, "id" | "status" | "priority" | "minutes"> &
	Pick<CallQuestion, "question" | "followUps" | "listenFor">;

/** The interview's plan as the agent holds it: the brief, then the sections and their questions. */
export async function readPlan(scope: InterviewScope) {
	const interview = await models.interviews.get(scope.interviewId);
	if (interview === null || interview.applicationId !== scope.applicationId)
		throw new Error("No such interview.");
	const [plan, sections] = await Promise.all([
		readCallPlan(interview.plan),
		models.interviews.sections(interview.id),
	]);
	return {
		brief: plan.brief,
		sections: sections.map((section) => planned(section, plan.sections)),
	};
}

/** The plan the engine kept in the bucket, under the interview's `plan` key. */
async function readCallPlan(key: string) {
	const object = await bucket().get(key);
	if (object === null) throw new Error("The interview's plan is missing.");
	return CallPlanSchema.parse(await object.json());
}

/**
 * A section as the agent holds it: D1's, with its status and its questions' ids and statuses,
 * joined to the plan's words for each question. The engine wrote both from one plan, D1's rows at
 * the plan's positions (its interview/plan.ts, `callSections`), so position joins them:
 *
 *   D1 culture-fit at 3, question 0 (id 7c1e…, done)  +  plan's sections[3].questions[0]
 *   → { name: "culture-fit", status: "in-progress", questions: [{ id: "7c1e…", status: "done",
 *       question: "How do you handle feedback…", followUps: […], listenFor: […], … }, …] }
 */
function planned(section: InterviewSection, call: readonly CallSection[]) {
	const words = call.at(section.position);
	if (words === undefined || words.name !== section.name)
		throw new Error(`The interview's plan has no section ${section.name}.`);
	return {
		name: section.name,
		status: sectionStatus(section.questions),
		questions: section.questions.map((question) =>
			plannedQuestion(question, words.questions.at(question.position)),
		),
	};
}

/** A question as the agent holds it, from D1's row and the plan's words for it. */
function plannedQuestion(row: InterviewQuestion, words: CallQuestion | undefined): PlannedQuestion {
	if (words === undefined) throw new Error(`The interview's plan has no question ${row.id}.`);
	const { id, status, priority, minutes } = row;
	const { question, followUps, listenFor } = words;
	return { id, status, priority, minutes, question, followUps, listenFor };
}

/** What marking a question returns: where it stands now, and the interview's progress. */
export type Marked = {
	question: { id: string; status: QuestionStatus };
	progress: InterviewProgress;
};

/**
 * Why a question did not end up where the agent marked it, by where it stands, for the model to
 * correct itself:
 *
 *   finish-question(done) on a pending question → "…never started…"
 *   start-question on a done question           → "…already done…"
 */
const MISMARKED: Record<QuestionStatus, string> = {
	pending:
		"This question was never started: call start-question before asking it, or finish it as skipped.",
	"in-progress": "This question is in progress: finish it as done or skipped.",
	done: "This question is already done: go on to the next pending question.",
	skipped: "This question was already skipped: go on to the next pending question.",
};

/** Marks the question as being asked, from now. */
export async function startQuestion(
	{ interviewId }: InterviewScope,
	{ questionId }: z.infer<typeof QuestionInput>,
): Promise<Marked> {
	await models.interviews.startQuestion({ interviewId, questionId, startedAt: Date.now() });
	return marked({ interviewId, questionId, wanted: "in-progress" });
}

/** Marks the question as done or skipped, from now. */
export async function finishQuestion(
	{ interviewId }: InterviewScope,
	{ questionId, status }: z.infer<typeof FinishInput>,
): Promise<Marked> {
	await models.interviews.finishQuestion({ interviewId, questionId, status, endedAt: Date.now() });
	return marked({ interviewId, questionId, wanted: status });
}

/**
 * The question after marking it, and the interview's progress; an error, for the model to read,
 * when it is not the interview's or did not end up `wanted` (MISMARKED). Marking it so again is
 * no error: the agent may repeat itself after a dropped call.
 */
async function marked({
	interviewId,
	questionId,
	wanted,
}: {
	interviewId: string;
	questionId: string;
	wanted: QuestionStatus;
}): Promise<Marked> {
	const sections = await models.interviews.sections(interviewId);
	const question = sections
		.flatMap(({ questions }) => questions)
		.find(({ id }) => id === questionId);
	if (question === undefined)
		throw new Error("No such question in this interview: use an id from get-plan.");
	if (question.status !== wanted) throw new Error(MISMARKED[question.status]);
	return {
		question: { id: question.id, status: question.status },
		progress: interviewProgress(sections),
	};
}

/** Keeps the agent's note, taken now. */
export async function addNote(
	{ interviewId }: InterviewScope,
	{ text, questionId }: z.infer<typeof NoteInput>,
) {
	await models.interviews.addNote({
		id: crypto.randomUUID(),
		interviewId,
		questionId,
		text,
		createdAt: Date.now(),
	});
	return { saved: true };
}

/**
 * Tells the application's workflow the interview ended, and why: it marks the interview completed
 * and settles its charge (the engine's workflows/application/interview.ts).
 */
export async function endInterview(
	{ applicationId, interviewId }: InterviewScope,
	{ reason }: z.infer<typeof EndInput>,
) {
	await workflows().application.signal(applicationId, {
		kind: "interview-ended",
		interviewId,
		reason,
	});
	return { ended: true };
}
