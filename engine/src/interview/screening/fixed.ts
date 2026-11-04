import { QUESTION_PRIORITIES } from "@xhire/common";
import { z } from "zod";

/**
 * The screening interview's sections we write ourselves, the same for every candidate, held
 * after the sections Sonnet plans for this candidate (plan.ts): culture fit, and the three
 * situations from the past that Mathew Lodge (ex-VP of Anaconda) asks about, as he asks them.
 */

/**
 * A question of the call, as the agent asks it: with how to dig into its answer, what a strong
 * answer shows (for judging the call later; never said aloud), its minutes and priority.
 */
export const CallQuestionSchema = z.strictObject({
	question: z.string().min(1),
	followUps: z.array(z.string()),
	listenFor: z.array(z.string()),
	minutes: z.number().int().positive(),
	priority: z.enum(QUESTION_PRIORITIES),
});

/** See CallQuestionSchema. */
export type CallQuestion = z.infer<typeof CallQuestionSchema>;

/** A section of the call: its name, and its questions in order. */
export const CallSectionSchema = z.strictObject({
	name: z.string().min(1),
	questions: z.array(CallQuestionSchema),
});

/** See CallSectionSchema. */
export type CallSection = z.infer<typeof CallSectionSchema>;

/** Our own sections, in the order the call holds them, after Sonnet's. */
export const FIXED_SECTIONS: CallSection[] = [
	{
		name: "culture-fit",
		questions: [
			{
				question: "How do you handle feedback, both when you receive it and when you give it?",
				followUps: [
					"Tell me about a piece of feedback that changed how you work.",
					"How do you give feedback to someone more senior than you?",
				],
				listenFor: [
					"A concrete example, not a principle.",
					"What they changed after the feedback, not only how they felt.",
				],
				minutes: 2,
				priority: "must",
			},
			{
				question: "Which working environment do you thrive in?",
				followUps: [
					"What did your best team so far do differently?",
					"How do you work when requirements are unclear?",
				],
				listenFor: [
					"How their answer fits the job's team, pace and workplace.",
					"Self-awareness: what does not work for them, and why.",
				],
				minutes: 2,
				priority: "must",
			},
		],
	},
	{
		name: "past-situations",
		questions: [
			{
				question:
					"Describe a time when a seemingly straightforward task revealed unexpected technical complexities. What made the situation difficult, and how did you resolve it?",
				followUps: [
					"When did you realise it was harder than it looked?",
					"What would you do differently next time?",
				],
				listenFor: [
					"Their own part in the resolution, not the team's.",
					"How they reasoned under uncertainty, and how they communicated it.",
				],
				minutes: 3,
				priority: "must",
			},
			{
				question:
					"Share an example of an architectural decision you made, such as choosing a data structure, designing a module, or optimizing performance, that had a long-term impact. What trade-offs did you consider, and would you change anything in retrospect?",
				followUps: [
					"Which alternative came closest, and why did you not choose it?",
					"How did you know the decision was right, or wrong, later?",
				],
				listenFor: [
					"Real trade-offs named, with their costs.",
					"Honest hindsight: what they would change.",
				],
				minutes: 3,
				priority: "if-time",
			},
			{
				question:
					"Describe a time you transformed a specific use case into a reusable abstraction, library, or internal tool. What motivated this decision, and how did you ensure the result remained simple and effective?",
				followUps: [
					"Who used it besides you, and what did they say?",
					"What did you leave out to keep it simple?",
				],
				listenFor: [
					"A real need behind the abstraction, not abstraction for its own sake.",
					"Judgement about simplicity: what they chose not to build.",
				],
				minutes: 3,
				priority: "if-time",
			},
		],
	},
];

/**
 * What our fixed sections ask about, one topic a question, in their order: what Sonnet must
 * leave to them, as its prompt and its plan's checks say (prompt.ts, plan.ts).
 */
export const FIXED_TOPICS = [
	"how they handle feedback",
	"the working environment they thrive in",
	"an unexpected technical challenge",
	"a long-term architectural decision",
	"a specific use case turned into a reusable abstraction or tool",
];

/**
 * The topics as one phrase, for a prompt or a check: "how they handle feedback; the working
 * environment they thrive in; …".
 */
export const FIXED_TOPICS_TEXT = FIXED_TOPICS.join("; ");

/**
 * The minutes the fixed sections' must questions take: 2 + 2 + 3 = 7, out of the interview's
 * 13 for must questions; the rest is Sonnet's (plan.ts, PLAN_MUST_MINUTES).
 */
export const FIXED_MUST_MINUTES = FIXED_SECTIONS.flatMap(({ questions }) => questions)
	.filter(({ priority }) => priority === "must")
	.reduce((sum, { minutes }) => sum + minutes, 0);
