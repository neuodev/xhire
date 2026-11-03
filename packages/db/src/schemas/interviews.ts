import {
	ApplicationIdSchema,
	CODE_LANGUAGES,
	INTERVIEW_END_REASONS,
	INTERVIEW_KINDS,
	InterviewIdSchema,
	InterviewQuestionIdSchema,
	NoteIdSchema,
	QUESTION_PRIORITIES,
	QUESTION_STATUSES,
	SectionIdSchema,
	SnapshotIdSchema,
} from "@xhire/common";
import { z } from "zod";

/**
 * The interviews a candidate is invited to (the interviews table): one of each kind per
 * application, from the invitation to its end; and each interview's plan as the call follows
 * it, its sections (interview_sections) and their questions (interview_questions); the notes
 * the agent takes during the call (interview_notes); and the code the candidate writes in the
 * technical interview (interview_code) and its snapshots (interview_snapshots).
 */

/**
 * Where an interview stands: invited (the candidate may join until it expires), completed
 * (the agent ended the call), expired (it was never ended in time).
 */
export const INTERVIEW_STATUSES = ["invited", "completed", "expired"] as const;

export const InterviewSchema = z.strictObject({
	id: InterviewIdSchema,
	applicationId: ApplicationIdSchema,
	kind: z.enum(INTERVIEW_KINDS),
	status: z.enum(INTERVIEW_STATUSES),
	/** The key, in the bucket, of its plan: interviews/<application id>/<id>/plan.json. */
	plan: z.string().min(1),
	invitedAt: z.number().int(),
	/** The last moment the candidate may join, in ms since the epoch. */
	expiresAt: z.number().int(),
	/** When the candidate first joined; null until then. */
	startedAt: z.number().int().nullable(),
	/** When it was completed or expired; null while invited. */
	endedAt: z.number().int().nullable(),
	/** Why the agent ended it; null unless completed. */
	endReason: z.enum(INTERVIEW_END_REASONS).nullable(),
});

export type Interview = z.infer<typeof InterviewSchema>;

/**
 * Where an interview stands for the candidate, at a moment: not invited (no interview yet), open
 * (they may join), expired (the invitation ran out), completed (the agent ended the call).
 */
export type InterviewStanding = "not-invited" | "open" | "expired" | "completed";

/**
 * Where `interview` stands at `now`, in ms since the epoch. An invitation past its expiresAt is
 * expired at once, before the engine's timer marks it so, which may lag by seconds:
 *
 *   null                                          → not-invited
 *   invited, expiresAt Oct 25, now Oct 20          → open
 *   invited, expiresAt Oct 25, now Oct 26          → expired
 *   expired                                       → expired
 *   completed                                     → completed
 */
export function interviewStanding(interview: Interview | null, now: number): InterviewStanding {
	if (interview === null) return "not-invited";
	if (interview.status === "completed") return "completed";
	if (interview.status === "expired" || now >= interview.expiresAt) return "expired";
	return "open";
}

/** One of a question's listen-for points, and whether the candidate's answer showed it. */
export const HeardPointSchema = z.strictObject({
	point: z.string().min(1),
	shown: z.boolean(),
});

export type HeardPoint = z.infer<typeof HeardPointSchema>;

/**
 * The lines of the candidate's repository a question shows, from 1, both ends included:
 *   { path: "src/limiter.ts", from: 42, to: 67 }
 */
export const QuestionCodeSchema = z.strictObject({
	path: z.string().min(1),
	from: z.number().int().positive(),
	to: z.number().int().positive(),
});

export type QuestionCode = z.infer<typeof QuestionCodeSchema>;

/** A question of a section, and where the call stands with it. */
export const InterviewQuestionSchema = z.strictObject({
	id: InterviewQuestionIdSchema,
	sectionId: SectionIdSchema,
	/** Where it comes in its section: 0 first. */
	position: z.number().int().nonnegative(),
	/** The question, as the agent asks it. Never shown to the candidate. */
	question: z.string().min(1),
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
	status: z.enum(QUESTION_STATUSES),
	startedAt: z.number().int().nullable(),
	endedAt: z.number().int().nullable(),
});

export type InterviewQuestion = z.infer<typeof InterviewQuestionSchema>;

/** How the agent finishes a question: answered (done), or moved on from (skipped). */
export const FINISHED_STATUSES = ["done", "skipped"] as const;

export type FinishedStatus = (typeof FINISHED_STATUSES)[number];

/** A note the agent took during the interview, about a question or the interview as a whole. */
export const InterviewNoteSchema = z.strictObject({
	id: NoteIdSchema,
	interviewId: InterviewIdSchema,
	/** The question it is about; null for the interview as a whole. */
	questionId: InterviewQuestionIdSchema.nullable(),
	text: z.string().min(1),
	createdAt: z.number().int(),
});

export type InterviewNote = z.infer<typeof InterviewNoteSchema>;

/** The most characters of code an interview keeps: far past any solution, far under a D1 row. */
export const MAX_CODE_LENGTH = 50_000;

/** Code a candidate wrote in their technical interview, and its language. */
export const CodeSchema = z.strictObject({
	language: z.enum(CODE_LANGUAGES),
	code: z.string().max(MAX_CODE_LENGTH),
});

/** See CodeSchema. */
export type Code = z.infer<typeof CodeSchema>;

/** The interview's code in one language, which brings the editor back when the candidate rejoins. */
export const InterviewCodeSchema = CodeSchema.extend({
	interviewId: InterviewIdSchema,
	savedAt: z.number().int(),
});

/** See InterviewCodeSchema. */
export type InterviewCode = z.infer<typeof InterviewCodeSchema>;

/** The interview's code when the candidate paused typing, for judging the call later. */
export const InterviewSnapshotSchema = CodeSchema.extend({
	id: SnapshotIdSchema,
	interviewId: InterviewIdSchema,
	/** When the candidate paused on it. */
	takenAt: z.number().int(),
});

/** See InterviewSnapshotSchema. */
export type InterviewSnapshot = z.infer<typeof InterviewSnapshotSchema>;

/** A section of an interview, in order, with its questions in order. */
export const InterviewSectionSchema = z.strictObject({
	id: SectionIdSchema,
	interviewId: InterviewIdSchema,
	/** As the interview's plan names it: resume-walkthrough, culture-fit, … */
	name: z.string().min(1),
	/** Where it comes in the interview: 0 first. */
	position: z.number().int().nonnegative(),
	questions: z.array(InterviewQuestionSchema),
});

export type InterviewSection = z.infer<typeof InterviewSectionSchema>;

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
