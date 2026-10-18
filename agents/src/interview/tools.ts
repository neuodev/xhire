import { llm } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import {
	INTERVIEW_END_REASONS,
	INTERVIEW_TOPIC,
	type InterviewUpdate,
	interviewProgress,
	type QuestionStatus,
} from "@xhire/common";
import { FINISHED_STATUSES } from "@xhire/db/node";
import { z } from "zod";

import { models } from "@/database";
import { workflows } from "@/workflows";

/**
 * The interviewer's tools, straight on D1 (@xhire/db) and the application's workflow: marking each
 * question as it asks and finishes it, taking notes, and ending the interview. The interview
 * comes from the agent's dispatch, never from the arguments, and each question the model names is
 * checked to be the interview's. Each mark tells the candidate's call the interview's progress
 * (INTERVIEW_TOPIC); the end tells it why, and closes the call.
 */

/** The interview the call holds, and the room the candidate's call is in. */
export type InterviewScope = { applicationId: string; interviewId: string; room: Room };

const QuestionInput = z.strictObject({
	questionId: z.uuid().describe("The question's id, as the plan gives it."),
});

const FinishInput = QuestionInput.extend({
	status: z
		.enum(FINISHED_STATUSES)
		.describe(
			"done: the candidate answered it. skipped: you move on without it, as time is short or it could not be answered.",
		),
});

const NoteInput = z.strictObject({
	text: z
		.string()
		.min(1)
		.describe("The note, in one or two sentences of English, for whoever judges the call."),
	questionId: z
		.uuid()
		.nullable()
		.describe("The question it is about, as the plan gives it; null for the interview as a whole."),
});

const EndInput = z.strictObject({
	reason: z
		.enum(INTERVIEW_END_REASONS)
		.describe(
			"covered: every question is done or skipped. out-of-time: the time ran out. candidate-asked: the candidate asked to stop.",
		),
});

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

/** Tells the candidate's call how the interview goes on (INTERVIEW_TOPIC). */
async function tell(room: Room, update: InterviewUpdate): Promise<void> {
	await room.localParticipant?.publishData(new TextEncoder().encode(JSON.stringify(update)), {
		reliable: true,
		topic: INTERVIEW_TOPIC,
	});
}

/**
 * After marking a question: tells the candidate's call the interview's progress, and returns where
 * the question stands, for the model; an error it reads when the question is not the interview's,
 * or did not end up `wanted` (MISMARKED). Marking it so again is no error: the agent may repeat
 * itself after a dropped call.
 */
async function marked(
	{ interviewId, room }: InterviewScope,
	{ questionId, wanted }: { questionId: string; wanted: QuestionStatus },
): Promise<{ status: QuestionStatus }> {
	const sections = await models.interviews.sections(interviewId);
	const question = sections
		.flatMap(({ questions }) => questions)
		.find(({ id }) => id === questionId);
	if (question === undefined)
		throw new llm.ToolError("No such question in this interview: use an id from the plan.");
	if (question.status !== wanted) throw new llm.ToolError(MISMARKED[question.status]);
	await tell(room, { kind: "progress", ...interviewProgress(sections) });
	return { status: question.status };
}

/** The interview's tools, for the model. */
export function interviewTools(scope: InterviewScope): llm.ToolContextEntry[] {
	const { applicationId, interviewId, room } = scope;
	return [
		llm.tool({
			name: "start-question",
			description:
				"Mark a question as being asked, just before you ask it. Returns where it stands.",
			parameters: QuestionInput,
			execute: async ({ questionId }) => {
				await models.interviews.startQuestion({ interviewId, questionId, startedAt: Date.now() });
				return marked(scope, { questionId, wanted: "in-progress" });
			},
		}),
		llm.tool({
			name: "finish-question",
			description:
				"Mark the question you were on as done once the candidate has answered it, or as skipped when you move on without it. Do it before starting the next question. Returns where it stands.",
			parameters: FinishInput,
			execute: async ({ questionId, status }) => {
				await models.interviews.finishQuestion({
					interviewId,
					questionId,
					status,
					endedAt: Date.now(),
				});
				return marked(scope, { questionId, wanted: status });
			},
		}),
		llm.tool({
			name: "note",
			description:
				"Keep a short note for whoever judges the call: something the candidate said worth keeping, a claim to weigh, a moment that stood out. Never tell the candidate.",
			parameters: NoteInput,
			execute: async ({ text, questionId }) => {
				await models.interviews.addNote({
					id: crypto.randomUUID(),
					interviewId,
					questionId,
					text,
					createdAt: Date.now(),
				});
				return { saved: true };
			},
		}),
		llm.tool({
			name: "end-interview",
			description:
				"End the interview, once you have said goodbye to the candidate, saying why it ended. Call it once; the call closes after it.",
			parameters: EndInput,
			execute: async ({ reason }, { ctx }) => {
				await workflows().application.signal(applicationId, {
					kind: "interview-ended",
					interviewId,
					reason,
				});
				await tell(room, { kind: "ended", reason });
				// Closes once the goodbye has been said.
				ctx.session.shutdown({ drain: true });
				return { ended: true };
			},
		}),
	];
}
