import { llm, log } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import {
	type ApplicationId,
	type CodeHighlight,
	check,
	type Deployment,
	type FailedCheck,
	failedChecks,
	type HIGHLIGHT_TOPIC,
	INTERVIEW_END_REASONS,
	INTERVIEW_TOPIC,
	type InterviewEndReason,
	type InterviewId,
	type InterviewQuestionId,
	InterviewQuestionIdSchema,
	type InterviewUpdate,
	interviewProgress,
	newNoteId,
	type QuestionStatus,
	type RepositoryHighlight,
	safe,
} from "@xhire/common";
import {
	FINISHED_STATUSES,
	type FinishedStatus,
	type InterviewQuestion,
	type InterviewSection,
} from "@xhire/db/node";
import { z } from "zod";

import { models } from "@/database";
import { type Clock, MINUTE_MS } from "@/interview/clock";
import { hintInterviewChanged } from "@/interview/session";

/**
 * The interviewer's tools, straight on D1 (@xhire/db) and the application's workflow: marking each
 * question as it asks and finishes it, taking notes, and ending the interview. The interview
 * comes from the agent's dispatch, never from the arguments, and each question the model names is
 * checked to be the interview's. Each mark tells the candidate's call the interview's progress
 * (INTERVIEW_TOPIC); the end tells it why, and closes the call.
 *
 * The decisions follow ARQ (@xhire/common, arq.ts): finishing a question, the model first recaps
 * the answer and lists what it heard, then decides, then checks itself; our code reads the check
 * back, and measures against the clock and the plan what the model cannot be trusted to: the
 * plan's order (`findStartRefusal`), and when a question or the interview may end (`findFinishRefusal`,
 * `findEndRefusal`). A refusal is the tool's answer (`{ refused }`), which the model reads and acts on,
 * not a thrown error: it is the interview going as planned, and LiveKit logs whatever a tool throws
 * as an ERROR. What is thrown is what should not happen: a question that is not the interview's, or
 * one that did not end up as it was marked.
 */

/** The interview the call holds, the room the candidate's call is in, and the call's clock. */
export type InterviewScope = {
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** The interview the call holds. */
	interviewId: InterviewId;
	/** The call's deployment, whose workflow hears the interview end. */
	deployment: Deployment;
	/** The room the candidate's call is in. */
	room: Room;
	/** The call's clock. */
	clock: Clock;
	/**
	 * What else happens as a question starts, before the model asks it, so nothing is left for it to
	 * decide: the technical interview highlights the question's lines (tasks/technical.ts).
	 */
	onQuestionStart?: (question: InterviewQuestion) => Promise<void>;
};

/** Naming a question. */
const QuestionInput = z.strictObject({
	/** The question, one of the plan's. */
	questionId: InterviewQuestionIdSchema.describe("The question's id, as the plan gives it."),
});

/** Finishing a question, in ARQ's order: recap, evidence, the decision, then the check. */
const FinishInput = QuestionInput.extend({
	/** What the candidate said, or why the question is skipped. */
	recap: z
		.string()
		.min(1)
		.describe(
			"Write this first. In one sentence of English: what the candidate said; for a question you skip, why you skip it.",
		),
	/** What the answer showed of each point a strong answer shows. */
	heard: z
		.array(
			z.strictObject({
				/** The point. */
				point: z.string().min(1).describe("One of the question's 'A strong answer shows' points."),
				/** Whether the answer showed it. */
				shown: z.boolean().describe("Whether the candidate's answer showed it."),
			}),
		)
		.describe(
			"Each of the question's 'A strong answer shows' points, and whether the answer showed it. Empty for a question you skip without asking.",
		),
	/** How the question ended. */
	status: z
		.enum(FINISHED_STATUSES)
		.describe(
			"done: the candidate answered it. skipped: you move on without it, as time is short or it could not be answered.",
		),
	/** The model's check of itself, which our code reads back (findFinishRefusal). */
	checks: z.strictObject({
		/** Whether it asked a follow-up on a vague answer. */
		dugIn: check(
			"When the answer was vague or short, did you ask at least one follow-up before finishing it? Yes for a clear, full answer, or a question you skip.",
		),
	}),
});

/** Keeping a note. */
const NoteInput = z.strictObject({
	/** The note. */
	text: z
		.string()
		.min(1)
		.describe("The note, in one or two sentences of English, for whoever judges the call."),
	/** The question it is about; null for the whole interview. */
	questionId: InterviewQuestionIdSchema.nullable().describe(
		"The question it is about, as the plan gives it; null for the interview as a whole.",
	),
});

/**
 * The reasons the model may end the interview for: every one but candidate-left, which only the engine
 * decides, once it finds the room empty past the invitation's time (engine/src/interview/decide.ts).
 * A model that hears nothing back, as when its own voice fails and the candidate cannot hear it, must
 * not take them for gone: ending it so skipped their evaluation and cancelled the charge, the interview
 * over for good.
 */
const MODEL_END_REASONS = INTERVIEW_END_REASONS.filter(
	(reason): reason is Exclude<InterviewEndReason, "candidate-left"> => reason !== "candidate-left",
);

/** Ending the interview. */
const EndInput = z.strictObject({
	/** Why the interview ends. */
	reason: z
		.enum(MODEL_END_REASONS)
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
const MISMARK_BY_STATUS: Record<QuestionStatus, string> = {
	pending:
		"This question was never started: call start-question before asking it, or finish it as skipped.",
	"in-progress": "This question is in progress: finish it as done or skipped.",
	done: "This question is already done: go on to the next pending question.",
	skipped: "This question was already skipped: go on to the next pending question.",
};

/** Every question of the plan, in order. */
export function listQuestions(sections: readonly InterviewSection[]): InterviewQuestion[] {
	return sections.flatMap(({ questions }) => questions);
}

/** The interview's question; an error the model reads when it is not one of the interview's. */
function findQuestion(sections: readonly InterviewSection[], questionId: InterviewQuestionId) {
	const question = listQuestions(sections).find(({ id }) => id === questionId);
	if (question === undefined)
		throw new llm.ToolError("No such question in this interview: use an id from the plan.");
	return question;
}

/**
 * Whether the question has had its minutes since it was started:
 *
 *   started 4 minutes ago, 3 minutes → true
 *   started 1 minute ago, 3 minutes  → false
 *   never started                    → false
 */
function hasHadItsMinutes(question: InterviewQuestion, now: number): boolean {
	if (question.startedAt === null) return false;
	return now - question.startedAt >= question.minutes * MINUTE_MS;
}

/**
 * Why our code refuses to start the question; null when it may. The plan is held in order (the
 * prompt's Flow), so every question before it is done or skipped first, and no other one is in
 * progress; a section left with pending questions would show as in progress on the candidate's
 * call while the next one goes on:
 *
 *   section 2's second question pending, starting section 3's first → "…finish or skip … first"
 *   another question in progress                                     → "…finish or skip … first"
 *   every question before it done or skipped                         → null
 *   the question itself in progress again, after a dropped call      → null
 */
function findStartRefusal(
	sections: readonly InterviewSection[],
	questionId: InterviewQuestionId,
): string | null {
	const questions = listQuestions(sections);
	const position = questions.findIndex(({ id }) => id === questionId);
	/** The first other question in the way: in progress anywhere, or pending before this one. */
	const open = questions.find(
		({ id, status }, index) =>
			id !== questionId && (status === "in-progress" || (status === "pending" && index < position)),
	);
	if (open === undefined) return null;
	return `The plan is held in order: finish or skip question ${open.id} ("${open.question}") before starting another.`;
}

/**
 * Why our code refuses to finish the question as the model asks; null when it may. Only must
 * questions are held to it, if-time ones being the model's to pace:
 *
 *   must, done, dugIn failed, 1 of its 3 minutes spent → "Ask one follow-up first: …"
 *   must, done, dugIn failed, its 3 minutes spent       → null (time to move on)
 *   must, skipped, never asked, 6 minutes left, 3 its   → "Ask it: …"
 *   must, skipped, asked                                → null (they could not answer)
 */
function findFinishRefusal({
	question,
	status,
	failed,
	left,
	now,
}: {
	question: InterviewQuestion;
	status: FinishedStatus;
	failed: readonly FailedCheck[];
	left: number;
	now: number;
}): string | null {
	if (question.priority !== "must") return null;
	/** Done: held back only for a vague answer, while the question still has minutes. */
	if (status === "done") {
		const [vague] = failed;
		if (vague === undefined || hasHadItsMinutes(question, now)) return null;
		return `Ask one follow-up before finishing it, as its answer was vague: ${vague.rationale}`;
	}
	/** Skipped: held back only when it was never asked and its minutes still fit. */
	if (question.status !== "pending" || left < question.minutes) return null;
	return `Must questions are asked while time is left, and ${left} minutes are: ask it, after start-question.`;
}

/**
 * Why our code refuses to end the interview for this reason; null when it may:
 *
 * The interview runs out of time only when its clock does, never because the must questions left no
 * longer fit: the minutes left go to as many of them as they hold, as the candidate's timer shows them.
 *
 *   covered, 2 questions not finished                → "2 questions are not done or skipped…"
 *   out-of-time, 6 minutes left, 9 of must questions → "6 minutes are left…"
 *   out-of-time, 0 minutes left                      → null
 *   candidate-asked                                  → null
 */
function findEndRefusal({
	reason,
	sections,
	left,
}: {
	reason: InterviewEndReason;
	sections: readonly InterviewSection[];
	left: number;
}): string | null {
	const unfinished = listQuestions(sections).filter(
		({ status }) => status === "pending" || status === "in-progress",
	);
	if (reason === "covered" && unfinished.length > 0)
		return `${unfinished.length} questions are not done or skipped: finish or skip each, then end the interview.`;
	if (reason === "out-of-time" && left > 0)
		return `${left} minutes are left: go on with the questions, keeping each short, and close only when the clock runs out.`;
	return null;
}

/**
 * What the candidate's call is told, each topic with the one message it reads, so a message on the
 * wrong topic does not compile:
 *
 *   { topic: INTERVIEW_TOPIC, message: { kind: "ended", reason: "covered" } }
 *   { topic: HIGHLIGHT_TOPIC, message: { start: 7, end: 8, version: 1_762_500_000_000 } }
 *   { topic: HIGHLIGHT_TOPIC, message: { path: "src/limiter.ts", start: 42, end: 67 } }
 */
export type CallMessage =
	| {
			/** Where the page reads how the interview goes. */
			topic: typeof INTERVIEW_TOPIC;
			/** How the interview goes. */
			message: InterviewUpdate;
	  }
	| {
			/** Where the page reads what the interviewer highlights. */
			topic: typeof HIGHLIGHT_TOPIC;
			/** The lines highlighted, of the candidate's code, or of a file of their repository. */
			message: CodeHighlight | RepositoryHighlight;
	  };

/**
 * Tells the candidate's call `message`, as JSON on `topic`. A failure is logged and goes no further: what
 * the call shows is never worth the interview, and whatever it missed is told again or is in D1.
 */
export async function safeTell(room: Room, { topic, message }: CallMessage): Promise<void> {
	const told = await safe(async () => {
		const bytes = new TextEncoder().encode(JSON.stringify(message));
		await room.localParticipant?.publishData(bytes, { reliable: true, topic });
	});
	if (told.errored()) log().warn({ err: told.error(), topic }, "could not tell the call");
}

/** How an interview ended, and everyone there is to tell. */
type InterviewEnd = Pick<
	InterviewScope,
	"applicationId" | "interviewId" | "deployment" | "room"
> & {
	reason: InterviewEndReason;
};

/**
 * Tells the application's workflow to look at the interview, and the candidate's call that it ended,
 * at the same time, so the call closes at once however long the workflow takes to hear. Neither failing
 * stops the other, or the end: D1 already holds it, and the workflow's own look finds it, so each logs
 * its own failure and the tool goes on.
 */
export async function announceInterviewEnd(end: InterviewEnd): Promise<void> {
	const message: InterviewUpdate = { kind: "ended", reason: end.reason };
	await Promise.all([
		hintInterviewChanged(end),
		safeTell(end.room, { topic: INTERVIEW_TOPIC, message }),
	]);
}

/**
 * After marking a question: tells the candidate's call the interview's progress, and returns where
 * the question stands, for the model; an error it reads when the question did not end up
 * `wanted` (MISMARK_BY_STATUS). Marking it so again is no error: the agent may repeat itself after a
 * dropped call. The mark is in D1 whether the call hears or not, and the next one tells the whole
 * progress again.
 */
async function confirmMarked(
	{ interviewId, room }: InterviewScope,
	{ questionId, wanted }: { questionId: InterviewQuestionId; wanted: QuestionStatus },
): Promise<{ status: QuestionStatus }> {
	const sections = await models.interviews.readSections(interviewId);
	const question = findQuestion(sections, questionId);
	if (question.status !== wanted) throw new llm.ToolError(MISMARK_BY_STATUS[question.status]);
	await safeTell(room, {
		topic: INTERVIEW_TOPIC,
		message: { kind: "progress", ...interviewProgress(sections) },
	});
	return { status: question.status };
}

/** The interview's tools, for the model. */
export function buildInterviewTools(scope: InterviewScope): llm.ToolContextEntry[] {
	const interviewId = scope.interviewId;
	return [
		llm.tool({
			name: "start-question",
			description:
				"Mark a question as being asked, just before you ask it, once every question before it is done or skipped. Returns where it stands, or why it refused.",
			parameters: QuestionInput,
			execute: async ({ questionId }) => {
				const sections = await models.interviews.readSections(interviewId);
				const question = findQuestion(sections, questionId);
				const refused = findStartRefusal(sections, questionId);
				if (refused !== null) return { refused };
				/** The first question starts the interview, in D1 and on the clock, at the same moment. */
				const now = Date.now();
				await models.interviews.startQuestion({ interviewId, questionId, startedAt: now });
				scope.clock.stopwatch.start(now);
				const started = await confirmMarked(scope, { questionId, wanted: "in-progress" });
				await scope.onQuestionStart?.(question);
				return started;
			},
		}),
		llm.tool({
			name: "finish-question",
			description:
				"Finish the question you were on: done once the candidate has answered it, or skipped when you move on without it. Recap what you heard first. Do it before starting the next question. Returns where it stands, or why it refused.",
			parameters: FinishInput,
			execute: async ({ questionId, recap, heard, status, checks }) => {
				const now = Date.now();
				const sections = await models.interviews.readSections(interviewId);
				const question = findQuestion(sections, questionId);
				const failed = failedChecks(checks);
				const refused = findFinishRefusal({
					question,
					status,
					failed,
					left: scope.clock.readMinutesLeft(),
					now,
				});
				if (refused !== null) return { refused };
				await models.interviews.finishQuestion({
					interviewId,
					questionId,
					status,
					endedAt: now,
					recap,
					heard,
				});
				return confirmMarked(scope, { questionId, wanted: status });
			},
		}),
		llm.tool({
			name: "note",
			description:
				"Keep a short note for whoever judges the call: something the candidate said worth keeping, a claim to weigh, a moment that stood out. Never tell the candidate.",
			parameters: NoteInput,
			execute: async ({ text, questionId }) => {
				await models.interviews.addNote({
					id: newNoteId(),
					interviewId,
					questionId,
					text,
					createdAt: Date.now(),
				});
				return { saved: true };
			},
		}),
		buildEndInterviewTool(scope),
	];
}

/**
 * The tool the model ends the interview with, once it said goodbye, which closes the call: with the
 * plan's other tools, and alone in a call of the coding question alone, which has no plan, so
 * nothing is left unfinished to refuse it.
 */
export function buildEndInterviewTool(
	scope: Pick<InterviewScope, "applicationId" | "interviewId" | "deployment" | "room" | "clock">,
) {
	const interviewId = scope.interviewId;
	return llm.tool({
		name: "end-interview",
		description:
			"End the interview, once you have said goodbye to the candidate, saying why it ended. Call it once; the call closes after it, unless it returns why it refused.",
		parameters: EndInput,
		execute: async ({ reason }, { ctx }) => {
			const sections = await models.interviews.readSections(interviewId);
			const refused = findEndRefusal({ reason, sections, left: scope.clock.readMinutesLeft() });
			if (refused !== null) return { refused };
			/**
			 * Written before the workflow is told to look, so the look finds it, as does any later one
			 * if the telling fails. The run ending it again changes nothing.
			 */
			await models.interviews.end({ id: interviewId, reason, endedAt: Date.now() });
			await announceInterviewEnd({
				applicationId: scope.applicationId,
				interviewId,
				deployment: scope.deployment,
				room: scope.room,
				reason,
			});
			/**
			 * Closes once this turn is over, its goodbye said. Not from here: the close waits for the
			 * turn to play out, and the turn waits for this tool, so LiveKit throws
			 * SpeechHandleCircularWaitError.
			 */
			ctx.speechHandle.addDoneCallback(() => ctx.session.shutdown({ drain: true }));
			return { ended: true };
		},
	});
}
