import {
	ApplicationIdSchema,
	CODE_LANGUAGES,
	CodeVersionSchema,
	INTERVIEW_END_REASONS,
	INTERVIEW_KINDS,
	type InterviewEndReason,
	InterviewIdSchema,
	InterviewQuestionIdSchema,
	LineRangeSchema,
	NoteIdSchema,
	QUESTION_PRIORITIES,
	QUESTION_STATUSES,
	SectionIdSchema,
	SOLUTION_APPROACHES,
	SOLUTION_STATUSES,
} from "@xhire/common";
import { z } from "zod";

/**
 * The interviews a candidate is invited to (the interviews table): one of each kind per
 * application, from the invitation to its end; and each interview's plan as the call follows
 * it, its sections (interview_sections) and their questions (interview_questions); the notes
 * the agent takes during the call (interview_notes); each instance of its room
 * (interview_sessions); and the code the candidate writes in the technical interview
 * (interview_code), and the solutions the interviewer saved from it (interview_solutions).
 */

/** An hour, in ms: 60 × 60 × 1,000. */
const HOUR_MS = 3_600_000;

/**
 * Where an interview stands: invited (the candidate may join until it expires), completed
 * (it ended, with a reason), dormant (they never reached a question in time).
 */
export const INTERVIEW_STATUSES = ["invited", "completed", "dormant"] as const;

/**
 * How long a connect holds the invitation open, in ms: longer than any call should run, so it never
 * runs out during one, and the technical interview's code keeps saving.
 *
 *   connects at 10:00, invitation ends in 5 days → unchanged
 *   connects at 10:00, invitation ends at 10:30  → ends at 12:00
 */
export const CALL_HOLD_MS = 2 * HOUR_MS;

/**
 * How long the first question leaves the candidate to finish, in ms: one day, so someone starting
 * near the deadline can still come back.
 *
 *   starts on day 1 at 10:00 → max(day 7, day 2) = day 7, unchanged
 *   starts on day 6.9        → max(day 7, day 7.9) = day 7.9
 */
export const START_GRACE_MS = 24 * HOUR_MS;

/**
 * An interview's fields, before the rules across them: what InterviewWithProgressSchema extends, as a
 * schema with rules cannot be extended.
 */
const InterviewFieldsSchema = z.strictObject({
	/** Its id, also the name of its room in LiveKit. */
	id: InterviewIdSchema,
	/** The application it belongs to. */
	applicationId: ApplicationIdSchema,
	/** Screening or technical: one of each per application. */
	kind: z.enum(INTERVIEW_KINDS),
	/** Where it stands. */
	status: z.enum(INTERVIEW_STATUSES),
	/** The key, in the bucket, of its plan: applications/<application id>/interviews/<kind>/plan.json. */
	plan: z.string().min(1),
	/** When the engine invited them, in ms since the epoch. */
	invitedAt: z.number().int(),
	/** The last moment the candidate may join, in ms since the epoch. A call and the first question move it. */
	expiresAt: z.number().int(),
	/** When they first opened its page; null until then. */
	openedAt: z.number().int().nullable(),
	/** When they first connected to the call; null until then. */
	joinedAt: z.number().int().nullable(),
	/** When they last connected again; null until they do. */
	rejoinedAt: z.number().int().nullable(),
	/** When its first question began; null until then. Only this starts an interview. */
	startedAt: z.number().int().nullable(),
	/** When the engine last found them gone; null again once they connect. */
	leftAt: z.number().int().nullable(),
	/** When it was completed or went dormant; null while invited. */
	endedAt: z.number().int().nullable(),
	/** Why it ended; null unless completed. */
	endReason: z.enum(INTERVIEW_END_REASONS).nullable(),
	/** The key, in the bucket, of its final video; null until it is built. */
	video: z.string().min(1).nullable(),
});

/** An interview, with how far it got, as a probe reads it (docs/interview/lifecycle/probe.md). */
export const InterviewWithProgressSchema = InterviewFieldsSchema.extend({
	/** Must questions neither done nor skipped. */
	mustLeft: z.number().int().nonnegative(),
	/**
	 * The time talked across all its sessions from its first question on, in ms: seenAt − the later of
	 * openedAt and the interview's startedAt, summed; 0 before it starts.
	 */
	talkedMs: z.number().int().nonnegative(),
});

/** See InterviewWithProgressSchema. */
export type InterviewWithProgress = z.infer<typeof InterviewWithProgressSchema>;

/**
 * An interview as its row keeps it. Its rules are here rather than in the table's CHECKs:
 *
 *   expiresAt after invitedAt
 *   endedAt set      ⇔ no longer invited
 *   endReason set    ⇔ completed
 */
export const InterviewSchema = InterviewFieldsSchema.refine(
	(interview) => interview.expiresAt > interview.invitedAt,
	{ error: "An interview expires after its invitation" },
)
	.refine((interview) => (interview.status === "invited") === (interview.endedAt === null), {
		error: "An interview has an end exactly when it is no longer invited",
	})
	.refine((interview) => (interview.status === "completed") === (interview.endReason !== null), {
		error: "An interview has an end reason exactly when it is completed",
	});

/** See InterviewSchema. */
export type Interview = z.infer<typeof InterviewSchema>;

/**
 * Where an interview stands for the candidate, at a moment: not invited (no interview yet), open
 * (they may join), dormant (the invitation ran out), completed (it ended).
 */
export type InterviewStanding = "not-invited" | "open" | "dormant" | "completed";

/**
 * Where `interview` stands at `now`, in ms since the epoch. An invitation past its expiresAt is
 * closed at once, before the engine marks it so, which may lag by seconds:
 *
 *   null                                          → not-invited
 *   invited, expiresAt Oct 25, now Oct 20          → open
 *   invited, expiresAt Oct 25, now Oct 26          → dormant
 *   dormant                                       → dormant
 *   completed                                     → completed
 */
export function interviewStanding(interview: Interview | null, now: number): InterviewStanding {
	if (interview === null) return "not-invited";
	if (interview.status === "completed") return "completed";
	if (interview.status === "dormant" || now >= interview.expiresAt) return "dormant";
	return "open";
}

/**
 * Why an instance of the call's room closed, from LiveKit's own reasons, in our spelling. A session
 * with none is one whose process died.
 */
export const SESSION_CLOSE_REASONS = [
	"participant-disconnected",
	"error",
	"job-shutdown",
	"user-initiated",
] as const;

/** See SESSION_CLOSE_REASONS. */
export type SessionCloseReason = (typeof SESSION_CLOSE_REASONS)[number];

/** One instance of an interview's room, as the agent keeps it while the call lasts. */
export const InterviewSessionSchema = z.strictObject({
	/** LiveKit's id for this instance (RM_…): the room closes after a call, and joining opens another. */
	roomSid: z.string().min(1),
	/** The interview it is a call of. */
	interviewId: InterviewIdSchema,
	/** When the agent's session opened, in ms since the epoch. */
	openedAt: z.number().int(),
	/** When the agent last wrote that it was still going, in ms since the epoch. */
	seenAt: z.number().int(),
	/** Why it closed; null while it lasts, or when the process died. */
	closeReason: z.enum(SESSION_CLOSE_REASONS).nullable(),
});

/** See InterviewSessionSchema. */
export type InterviewSession = z.infer<typeof InterviewSessionSchema>;

/** One of a question's listen-for points, and whether the candidate's answer showed it. */
export const HeardPointSchema = z.strictObject({
	/** What a strong answer shows, as the plan's listenFor says it. */
	point: z.string().min(1),
	/** Whether the answer showed it. */
	shown: z.boolean(),
});

/** See HeardPointSchema. */
export type HeardPoint = z.infer<typeof HeardPointSchema>;

/**
 * The lines of the candidate's repository a question shows, from 1, both ends included:
 *   { path: "src/limiter.ts", from: 42, to: 67 }
 */
export const QuestionCodeSchema = z.strictObject({
	/** The file, from the repository's root. */
	path: z.string().min(1),
	/** The first line. */
	from: z.number().int().positive(),
	/** The last line. */
	to: z.number().int().positive(),
});

/** See QuestionCodeSchema. */
export type QuestionCode = z.infer<typeof QuestionCodeSchema>;

/**
 * A question's fields, before the rules across them: what its row's own schema extends
 * (models/interviews.ts), as a schema with rules cannot be.
 */
export const InterviewQuestionFieldsSchema = z.strictObject({
	/** Its id, the same each time the plan is written. */
	id: InterviewQuestionIdSchema,
	/** The section it belongs to. */
	sectionId: SectionIdSchema,
	/** Where it comes in its section: 0 first. */
	position: z.number().int().nonnegative(),
	/** The question, as the agent asks it. Never shown to the candidate. */
	question: z.string().min(1),
	/** Must, always asked, or if-time, asked only while time is left. */
	priority: z.enum(QUESTION_PRIORITIES),
	/** The minutes the plan gives it. */
	minutes: z.number().int().positive(),
	/** The follow-ups the agent digs into the answer with. */
	followUps: z.array(z.string()),
	/** What a strong answer shows, and a weak one: never said aloud; for judging the call later. */
	listenFor: z.array(z.string()),
	/** The lines the editor highlights as it is asked; null for a question that shows none. */
	code: QuestionCodeSchema.nullable(),
	/** What the answer is judged against: never said aloud; null for nothing to weigh against. */
	truth: z.string().nullable(),
	/** The agent's recap of the answer as it finished the question, or why it skipped it. */
	recap: z.string().nullable(),
	/** Each listen-for point, and whether the answer showed it; null until it is finished. */
	heard: z.array(HeardPointSchema).nullable(),
	/** Where the call stands with it. */
	status: z.enum(QUESTION_STATUSES),
	/** When it was first asked; null while it was not. */
	startedAt: z.number().int().nullable(),
	/** When it was done or skipped; null until then. */
	endedAt: z.number().int().nullable(),
});

/**
 * A question of a section, and where the call stands with it. Its rules are here rather than in the
 * table's CHECKs:
 *
 *   pending              → neither time set
 *   in-progress or done  → startedAt set
 *   done or skipped      ⇔ endedAt set
 */
export const InterviewQuestionSchema = InterviewQuestionFieldsSchema.refine(
	(question) =>
		question.status !== "pending" || (question.startedAt === null && question.endedAt === null),
	{ error: "A pending question has neither started nor ended" },
)
	.refine(
		(question) =>
			!(question.status === "in-progress" || question.status === "done") ||
			question.startedAt !== null,
		{ error: "A question in progress or done has started" },
	)
	.refine(
		(question) =>
			(question.status === "done" || question.status === "skipped") === (question.endedAt !== null),
		{ error: "A question has ended exactly when it is done or skipped" },
	);

/** See InterviewQuestionSchema. */
export type InterviewQuestion = z.infer<typeof InterviewQuestionSchema>;

/** How the agent finishes a question: answered (done), or moved on from (skipped). */
export const FINISHED_STATUSES = ["done", "skipped"] as const;

/** See FINISHED_STATUSES. */
export type FinishedStatus = (typeof FINISHED_STATUSES)[number];

/** A note the agent took during the interview, about a question or the interview as a whole. */
export const InterviewNoteSchema = z.strictObject({
	/** Its id. */
	id: NoteIdSchema,
	/** The interview it was taken in. */
	interviewId: InterviewIdSchema,
	/** The question it is about; null for the interview as a whole. */
	questionId: InterviewQuestionIdSchema.nullable(),
	/** The note, in the agent's words. */
	text: z.string().min(1),
	/** When it was taken, in ms since the epoch. */
	createdAt: z.number().int(),
});

/** See InterviewNoteSchema. */
export type InterviewNote = z.infer<typeof InterviewNoteSchema>;

/**
 * The most characters of code an interview keeps, and the editor holds: a long solution is 3,000 to
 * 5,000, and the whole code goes to the model before each reply, so at about 4 characters a token
 * this caps it at 20,000 / 4 = 5,000 tokens a reply.
 */
export const MAX_CODE_LENGTH = 20_000;

/** Code a candidate wrote in their technical interview, and its language. */
export const CodeSchema = z.strictObject({
	/** The language it is written in. */
	language: z.enum(CODE_LANGUAGES),
	/** The code, as typed. */
	code: z.string().max(MAX_CODE_LENGTH),
});

/** See CodeSchema. */
export type Code = z.infer<typeof CodeSchema>;

/**
 * The candidate's editor as their page streams it to the agent on CODE_TOPIC: the code on screen,
 * its language, the lines selected, null when none are, and its version, which the agent's
 * highlights name (CodeHighlightSchema):
 *   { language: "typescript", code: "function findSum…", selection: { start: 4, end: 9 },
 *     version: 1_762_500_000_000 }
 */
export const EditorCodeSchema = CodeSchema.extend({
	/** The lines selected, counted from 1; null when nothing is. */
	selection: LineRangeSchema.nullable(),
	/** Which state of the editor this is. */
	version: CodeVersionSchema,
});

/** See EditorCodeSchema. */
export type EditorCode = z.infer<typeof EditorCodeSchema>;

/** The interview's code in one language, which brings the editor back when the candidate rejoins. */
export const InterviewCodeSchema = CodeSchema.extend({
	/** The interview it was written in. */
	interviewId: InterviewIdSchema,
	/** When it was saved, in ms since the epoch, by the server's clock. */
	savedAt: z.number().int(),
});

/** See InterviewCodeSchema. */
export type InterviewCode = z.infer<typeof InterviewCodeSchema>;

/** The most characters of a complexity the interviewer gives: "O(n log n)" is 10, so 100 is ample. */
export const MAX_COMPLEXITY_LENGTH = 100;

/** The most characters of the interviewer's notes on a solution: a few sentences, never an essay. */
export const MAX_SOLUTION_NOTES_LENGTH = 2_000;

/**
 * A solution the interviewer saved from the candidate's code (interview_solutions): the code as the
 * interviewer last saw it, and what it judged of it, each part optional:
 *   { approach: "naive", language: "python", code: "def two_sum…", time: "O(n^2)", space: "O(1)",
 *     status: "working", notes: null, … }
 */
export const InterviewSolutionSchema = CodeSchema.extend({
	/** The interview it was written in. */
	interviewId: InterviewIdSchema,
	/** Which of the solutions asked for it is. */
	approach: z.enum(SOLUTION_APPROACHES),
	/** Its time complexity, "O(n log n)"; null when not given. */
	time: z.string().min(1).max(MAX_COMPLEXITY_LENGTH).nullable(),
	/** Its space complexity, "O(n)"; null when not given. */
	space: z.string().min(1).max(MAX_COMPLEXITY_LENGTH).nullable(),
	/** Whether it works, or is unfinished or wrong; null when not given. */
	status: z.enum(SOLUTION_STATUSES).nullable(),
	/** The interviewer's notes for whoever reviews it, never told the candidate; null when none. */
	notes: z.string().min(1).max(MAX_SOLUTION_NOTES_LENGTH).nullable(),
	/** When it was saved, in ms since the epoch. */
	savedAt: z.number().int(),
});

/** See InterviewSolutionSchema. */
export type InterviewSolution = z.infer<typeof InterviewSolutionSchema>;

/**
 * Why a screening interview's evaluation was skipped, so its charge is cancelled: no question was done, or
 * nothing said can be read.
 */
export const SCREENING_SKIP_REASONS = ["no-question-done", "no-transcript"] as const;

/** See SCREENING_SKIP_REASONS. */
export type ScreeningSkipReason = (typeof SCREENING_SKIP_REASONS)[number];

/**
 * Why a technical interview's evaluation was skipped, so its charge is cancelled: neither half was reached,
 * or a half was reached with nothing said in it to read.
 */
export const TECHNICAL_SKIP_REASONS = ["no-half-judged", "no-transcript"] as const;

/** See TECHNICAL_SKIP_REASONS. */
export type TechnicalSkipReason = (typeof TECHNICAL_SKIP_REASONS)[number];

/** How an interview went, as our code measured it, never a model. */
export const InterviewSummarySchema = z.strictObject({
	/** Why it ended. */
	reason: z.enum(INTERVIEW_END_REASONS),
	/** Its must questions: how many were done, of how many. */
	must: z.strictObject({ done: z.int().nonnegative(), total: z.int().nonnegative() }),
	/** The time talked across its sessions, in ms. */
	talkedMs: z.int().nonnegative(),
	/** Its calls' transcripts: how many were read, and how many were lost. */
	transcripts: z.strictObject({ read: z.int().nonnegative(), lost: z.int().nonnegative() }),
});

/** See InterviewSummarySchema. */
export type InterviewSummary = z.infer<typeof InterviewSummarySchema>;

/** How a technical interview went: an interview's summary, with its handover and its solutions. */
export const TechnicalSummarySchema = InterviewSummarySchema.extend({
	/** Whether the call moved on to the coding question. */
	handover: z.boolean(),
	/** The solutions the interviewer saved, in the order they were asked for. */
	approaches: z.array(z.enum(SOLUTION_APPROACHES)),
});

/** See TechnicalSummarySchema. */
export type TechnicalSummary = z.infer<typeof TechnicalSummarySchema>;

/** Clef's answers, by question and option: `{ "technical-depth": { deep: 0.8, working: 0.2 } }`. */
const AnswersSchema = z.record(z.string(), z.record(z.string(), z.number()));

/**
 * The ids of what Clef is asked about a screening interview as a whole, as its report's `answers`
 * key them: the engine asks and scores them (interview/screening/questions.ts, scoring/screening.ts),
 * the recruiter's page and tools read them, in the order declared here. Each question asked in the
 * call is asked about apart (question-n).
 *   answers["stands-behind-cv"] → { "stands-behind": 0.8, wavered: 0.2 }
 */
export const SCREENING_QUESTIONS = {
	experience: "experience",
	ownership: "ownership",
	technicalDepth: "technical-depth",
	aiJudgement: "ai-judgement",
	collaboration: "collaboration",
	problemSolving: "problem-solving",
	standsBehindCv: "stands-behind-cv",
} as const;

/**
 * What evaluating a screening interview found: why it was skipped, or Clef's answers, a probability per
 * option of each question, and the key of what it read; and how the interview went either way.
 */
export const ScreeningReportSchema = z.strictObject({
	/** Why the evaluation was skipped, so Clef was not asked; null when it was. */
	skipped: z.enum(SCREENING_SKIP_REASONS).nullable(),
	/** How the interview went. */
	summary: InterviewSummarySchema,
	/** Clef's answers. */
	answers: AnswersSchema,
	/** The key of what Clef was sent; null when it was not asked. */
	prompt: z.string().nullable(),
});

/** See ScreeningReportSchema. */
export type ScreeningReport = z.infer<typeof ScreeningReportSchema>;

/**
 * What evaluating a technical interview found, as for screening, with one request per half: the review's
 * and the coding question's answers in one, as their questions' ids never meet, and what each was sent.
 *
 *   both halves judged               → prompts { review: "…/review.txt", coding: "…/coding.txt" }
 *   left before the coding question  → prompts { review: "…/review.txt", coding: null }
 *   skipped                          → prompts { review: null, coding: null }, answers {}
 */
export const TechnicalReportSchema = z.strictObject({
	/** Why the evaluation was skipped, so Clef was not asked; null when it was. */
	skipped: z.enum(TECHNICAL_SKIP_REASONS).nullable(),
	/** How the interview went. */
	summary: TechnicalSummarySchema,
	/** Clef's answers about both halves. */
	answers: AnswersSchema,
	/** The key of what Clef was sent about each half; null for a half it was not asked about. */
	prompts: z.strictObject({ review: z.string().nullable(), coding: z.string().nullable() }),
});

/** See TechnicalReportSchema. */
export type TechnicalReport = z.infer<typeof TechnicalReportSchema>;

/** What evaluating an interview found, of either kind: their fields tell them apart. */
export const InterviewReportSchema = z.union([ScreeningReportSchema, TechnicalReportSchema]);

/** See InterviewReportSchema. */
export type InterviewReport = z.infer<typeof InterviewReportSchema>;

/** What evaluating an interview found (the interview_evaluations table). */
export const InterviewEvaluationSchema = z.strictObject({
	/** The interview, which says the application. */
	interviewId: InterviewIdSchema,
	/** The version of the evaluation that wrote the report. */
	version: z.int().positive(),
	/** What it found. */
	report: InterviewReportSchema,
	/** When it was evaluated, in ms since the epoch. */
	createdAt: z.int(),
});

/** See InterviewEvaluationSchema. */
export type InterviewEvaluation = z.infer<typeof InterviewEvaluationSchema>;

/** Where an interview rests once it is over and evaluated. */
export type InterviewRest = "evaluated" | "abandoned" | "completed";

/**
 * Where an interview that ended rests, screening or technical, by whether it was evaluated and why it
 * ended. Only screening's `evaluated` is a gate the job moves candidates on from:
 *
 *   evaluated, covered or out-of-time       → evaluated
 *   evaluated, candidate-left or -asked     → abandoned: cut short
 *   not evaluated, whatever the reason      → completed: nothing to judge them by
 */
export function determineInterviewRest({
	evaluated,
	reason,
}: {
	/** Whether it was evaluated: it has a report, and the report was not skipped. */
	evaluated: boolean;
	/** Why it ended. */
	reason: InterviewEndReason;
}): InterviewRest {
	if (!evaluated) return "completed";
	if (reason === "covered" || reason === "out-of-time") return "evaluated";
	return "abandoned";
}

/** A section of an interview, in order, with its questions in order. */
export const InterviewSectionSchema = z.strictObject({
	/** Its id, the same each time the plan is written. */
	id: SectionIdSchema,
	/** The interview it belongs to. */
	interviewId: InterviewIdSchema,
	/** As the interview's plan names it: resume-walkthrough, culture-fit, … */
	name: z.string().min(1),
	/** Where it comes in the interview: 0 first. */
	position: z.number().int().nonnegative(),
	/** Its questions, in order. */
	questions: z.array(InterviewQuestionSchema),
});

/** See InterviewSectionSchema. */
export type InterviewSection = z.infer<typeof InterviewSectionSchema>;

/**
 * What an interview left of an application, as the recruiter's page and tools read it
 * (Interviews.readHeld).
 */
export type HeldInterview = {
	/** The interview itself. */
	interview: Interview;
	/** Its sections in order, each with its questions in order. */
	sections: readonly InterviewSection[];
	/** The interviewer's notes, the first first. */
	notes: readonly InterviewNote[];
	/** Each call it was held over, the first first. */
	sessions: readonly InterviewSession[];
	/** The time talked from its first question on, in ms. */
	talkedMs: number;
	/** The solutions the interviewer saved, simplest first; none in a screening interview. */
	solutions: readonly InterviewSolution[];
	/** What evaluating it found; null until that is written. */
	report: InterviewReport | null;
};

/** A question as the plan gives it: pending, until the call reaches it. */
export type NewInterviewQuestion = Pick<
	InterviewQuestion,
	| "id"
	| "position"
	| "question"
	| "priority"
	| "minutes"
	| "followUps"
	| "listenFor"
	| "code"
	| "truth"
>;

/** A section as the plan gives it, with its questions. */
export type NewInterviewSection = Pick<InterviewSection, "id" | "name" | "position"> & {
	questions: NewInterviewQuestion[];
};

/** An invitation, as the engine makes one: the interview, and its sections from the plan. */
export type NewInterview = Pick<
	Interview,
	"id" | "applicationId" | "kind" | "plan" | "invitedAt" | "expiresAt"
> & { sections: NewInterviewSection[] };
