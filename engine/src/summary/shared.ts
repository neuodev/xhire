/**
 * What every stage's summary shares (cv.ts, and each stage's file after it): the model, the language
 * it is written in, the system prompt's rules, how its message lists what Clef found, the ARQ schema
 * it answers in, and what Haiku reads when asked again. A summary says in words what the stage's
 * Clef report found, for the recruiter, and never contradicts it.
 */
import {
	type Check,
	type ClefQuestions,
	check,
	type Locale,
	type Model,
	prompt,
	render,
	section,
} from "@xhire/common";
import { z } from "zod";

/** The model that writes a summary. */
export const SUMMARY_MODEL: Model = "claude-haiku-5-5";

/** The version of the summaries' prompts and schemas, saved with each summary. */
export const SUMMARY_VERSION = 1;

/** The summary in English. */
const EnglishTextSchema = z
	.string()
	.min(1)
	.describe("The summary in English, for the recruiter: short, plain and quick to read.");

/** The summary in Arabic. */
const ArabicTextSchema = z
	.string()
	.min(1)
	.describe(
		"The summary in Arabic, for the recruiter: concise, plain and quick to read, saying what the English does.",
	);

/** What the summary's text holds, by the language it is written in. */
const TEXT_SCHEMA_BY_LANGUAGE = {
	ar: z.strictObject({ ar: ArabicTextSchema }),
	en: z.strictObject({ en: EnglishTextSchema }),
	both: z.strictObject({ en: EnglishTextSchema, ar: ArabicTextSchema }),
};

/** The language a summary is written in: Arabic, English, or both. */
export type SummaryLanguage = keyof typeof TEXT_SCHEMA_BY_LANGUAGE;

/** The language every summary is written in: change this line to write only Arabic or English. */
export const SUMMARY_LANGUAGE: SummaryLanguage = "both";

/** A summary as Haiku answers it, as far as our code reads it, whatever the stage. */
export type SummaryAnswer = {
	/** What the recruiter reads, in each language it is written in. */
	summary: Partial<Record<Locale, string>>;
	/** Haiku's checks of its own rules. */
	checks: Record<string, Check>;
};

/** Who Haiku is, and what the summary is for. */
export const identity = section({
	body: `
		You summarise one stage of a candidate's application at Xhire, a hiring platform, for the
		recruiter hiring for the job. Xhire's analysis already judged the stage: your summary says in
		words what it found, and what that means for the job.
	`,
});

/** How to read the message. */
export const messageRules = section({
	title: "The message",
	body: `
		- It holds the job, what our code measured of the stage, then what the analysis found: each
		  question it was asked, its likeliest answer, how likely it found that answer, and what the
		  answer means.
		- What our code measured are facts.
		- A question may point at a part of what the analysis read, such as (# Transcript). That part
		  is not in the message: read the finding without it.
		- Your summary agrees with every finding, and never overrules one.
	`,
});

/** How to write it. */
export const summaryRules = section({
	title: "The summary",
	body: `
		- Write for a recruiter who reads it at a glance: plain words, no filler, the most telling
		  point first.
		- Say what the stage found, and what it means for the job the message describes.
		- Say what the findings show of the candidate, never how they were found: no probabilities,
		  questions or classifier.
		- Where the analysis was unsure, say so in words ("seems", "may", "unclear"), and state as
		  fact only what it was sure of.
	`,
});

/** The languages it is written in. */
export const languageRules = section({
	title: "Languages",
	body: `
		- Write the summary in each language the schema asks for, each saying the same.
		- In Arabic, write for recruiters in Egypt: simple Modern Standard Arabic with a light
		  Egyptian touch, never heavy dialect. Adapt each idea rather than translating sentence by
		  sentence.
		- Keep names, technical terms and English words in Latin letters, as they are written: never
		  transliterate or translate them.
	`,
});

/** A minute, in ms. */
const MINUTE_MS = 60_000;

/** A time in ms, as whole minutes: 540,000 → 9; 570,000 → 9.5 → 10. */
export const minutes = render.custom((ms: number) => String(Math.round(ms / MINUTE_MS)));

/** Probabilities are shown as whole percents. */
const PERCENT = 100;

/**
 * One finding of the analysis, as a list item:
 *   - What seniority does the candidate's recent work show? …
 *     Answer: senior, 80% likely. Owns large pieces of work.
 */
export const finding = section({
	body: `
		- {question}
		  Answer: {option}, {probability}% likely. {meaning}
	`,
	variables: {
		question: render.string(),
		option: render.string(),
		/** A whole percent: 0.8 × 100 = 80; 0.666 × 100 = 66.6 → 67. */
		probability: render.custom((probability: number) => String(Math.round(probability * PERCENT))),
		meaning: render.optionalString("(not described)"),
	},
});

/** One finding: a question Clef was asked, the answer it found likeliest, and what that answer means. */
export type Finding = {
	/** The question, as Clef was asked it. */
	question: string;
	/** The answer it found likeliest. */
	option: string;
	/** How likely it found that answer, from 0 to 1. */
	probability: number;
	/** What the answer means; undefined when the question does not describe it. */
	meaning: string | undefined;
};

/**
 * Each question Clef was asked, with the answer it found likeliest and what that answer means, in the
 * order asked; a question it gave no answer to is left out, and none are listed when its questions were
 * not kept, as of a request never made:
 *
 *   { seniority: { instructions: "What seniority…", criteria: { senior: "Owns large work." } } },
 *   { seniority: { senior: 0.8, mid: 0.2 } }
 *   → [{ question: "What seniority…", option: "senior", probability: 0.8, meaning: "Owns large work." }]
 */
export function listFindings(
	questions: ClefQuestions | null,
	answers: Record<string, Record<string, number>>,
): Finding[] {
	if (questions === null) return [];
	return Object.entries(questions).flatMap(([id, question]) => {
		const probabilityByOption = answers[id];
		if (probabilityByOption === undefined) return [];

		/** The likeliest option: 0.8 before 0.2. */
		const likeliestOption = Object.entries(probabilityByOption)
			.toSorted(([, a], [, b]) => b - a)
			.at(0);
		if (likeliestOption === undefined) return [];
		const [option, probability] = likeliestOption;
		return [
			{ question: question.instructions, option, probability, meaning: question.criteria[option] },
		];
	});
}

/**
 * A stage's summary schema, asked in ARQ's order (@xhire/common, arq.ts): the job and what the analysis
 * found, in Haiku's own words; the evidence, with where each piece comes from; the
 * summary, in SUMMARY_LANGUAGE; then every summary's checks, and the stage's own (`stageChecks`).
 */
export function buildSummarySchema<const C extends Record<string, ReturnType<typeof check>>>(
	stageChecks: C,
) {
	return z.strictObject({
		jobInMyOwnWords: z
			.string()
			.describe("What the job needs, and at what level, in one or two sentences of your own."),
		reportInMyOwnWords: z
			.string()
			.describe(
				"What the analysis found, finding by finding, in your own words: its answer to each, and how sure it was.",
			),
		evidence: z
			.array(
				z.strictObject({
					quote: z.string().describe("The words that show it, copied from a finding or a measure."),
					where: z
						.string()
						.describe("Where they come from: a finding, by its question, or a measure."),
					shows: z
						.string()
						.describe("What they show of the candidate, for this job, in one sentence."),
				}),
			)
			.min(1)
			.describe(
				"What the findings and the measures show of the candidate, the most telling first.",
			),
		summary: TEXT_SCHEMA_BY_LANGUAGE[SUMMARY_LANGUAGE],
		checks: z.strictObject({
			agrees: check(
				"Does the summary agree with every finding and every measure, contradicting none?",
			),
			relevant: check(
				"Does the summary say what the findings mean for this job, as the message describes it?",
			),
			grounded: check(
				"Does every statement in the summary rest on the evidence above, saying nothing the findings or the measures do not show?",
			),
			hedged: check(
				"Does the summary say in words where the analysis was unsure, stating as fact only what it was sure of?",
			),
			matched: check("Does the summary say the same in each language it is written in?"),
			...stageChecks,
		}),
	});
}

/** A broken rule, as a bullet: "- agrees: It calls them mid; the analysis, senior." */
const brokenRule = section({
	body: "- {key}: {rationale}",
	variables: { key: render.string(), rationale: render.string() },
});

/**
 * The message that asks Haiku again, after its last summary: the rules it broke, and why.
 *
 *   summaryRevision.render({ failed: [{ key: "agrees", rationale: "It calls them mid." }] })
 *   → # Your last summary broke these rules
 *     - agrees: It calls them mid.
 *     Write the whole answer again. …
 */
export const summaryRevision = prompt(
	section({
		title: "Your last summary broke these rules",
		body: `
			{failed}

			Write the whole answer again. Keep what was right in the last one, and change only what
			each rule above needs.
		`,
		variables: { failed: render.array(brokenRule) },
	}),
);
