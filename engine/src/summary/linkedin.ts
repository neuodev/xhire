/**
 * What Haiku reads to summarise the LinkedIn: what reading it found (linkedin/questions.ts) and what
 * our code measured of it (linkedin/flags.ts), in words, from the very prompt Clef read (linkedin/state.ts:
 * the job, the profile, the CV to compare it with, the recommendations, then their posts and comments).
 *
 * - `linkedinSummaryInstructions`, the system prompt: every summary's rules, and the LinkedIn's own.
 * - `renderLinkedinSummaryMessage`, the message: the prompt Clef read, the flags, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { LinkedinReport } from "@xhire/db/schemas";

import { QUESTION } from "@/linkedin/questions";
import {
	buildSummarySchema,
	finding,
	identity,
	languageRules,
	listFindings,
	messageRules,
	summaryRules,
} from "@/summary/shared";

/** The system prompt: the same for every candidate, so it is cached. */
export const linkedinSummaryInstructions = prompt(
	identity,
	messageRules,
	section({
		title: "The LinkedIn",
		body: `
			- A profile is what the candidate says about themselves: report it as theirs, not as fact.
			- The CV is in the sources only to compare the profile with: name it only where the two
			  agree or differ.
			- The flags were measured by our code from the profile's own dates and counts: they are facts.
			- Of the photo, say only how it presents the candidate, never how they look.
		`,
	}),
	summaryRules,
	languageRules,
);

/** The schema Haiku answers in: every summary's, and the LinkedIn's own rules. */
export const LinkedinSummarySchema = buildSummarySchema({
	compared: check(
		"Does the summary name the CV only where the LinkedIn agrees or differs with it?",
	),
	fair: check(
		"Does the summary say nothing of how the candidate looks, only how their photo presents them?",
	),
});

/** One detail of a flag: "months 9". */
const flagDetail = section({
	body: "{name} {value}",
	variables: {
		name: render.string(),
		value: render.custom((value: string | number) => String(value)),
	},
});

/** One flag our code raised: "- gap: from 2021-04, to 2022-01, months 9". */
const flag = section({
	body: "- {name}: {details}",
	variables: { name: render.string(), details: render.array(flagDetail, "no details", ", ") },
});

/** The message's template: the prompt Clef read, the flags, then what Clef found. */
const messageTemplate = prompt(
	section({
		title: "What the analysis read",
		body: `
			<sources>
			{clefPrompt}
			</sources>
		`,
		variables: { clefPrompt: render.string() },
	}),
	section({
		title: "What the analysis measured of the LinkedIn",
		body: "{flags}",
		variables: { flags: render.array(flag, "(no flags)") },
	}),
	section({
		title: "What the analysis found about the LinkedIn",
		body: "{findings}",
		variables: { findings: render.array(finding, "(nothing)") },
	}),
);

/** What Clef answered about one recommendation, null for a question it gave no answer. */
type RecommendationAnswers = Pick<
	LinkedinReport["recommendations"][number],
	"relationship" | "quality"
>;

/** Everything the message is made of. */
export type LinkedinSummarySources = {
	/** The prompt Clef read: the job, the profile, the CV, the recommendations, posts and comments. */
	clefPrompt: string;
	/** The questions Clef was asked over it. */
	clefQuestions: ClefQuestions;
	/** What Clef answered about the profile as a whole. */
	clefAnswers: LinkedinReport["answers"];
	/** What Clef answered about each recommendation, in the order asked. */
	recommendationAnswers: RecommendationAnswers[];
	/** What our code measured of the profile. */
	flags: LinkedinReport["flags"];
};

/** An answer, each option's probability. */
type Answer = Record<string, number>;

/** One answer under the id it was asked by; none when Clef gave it none. */
function listAnswer(id: string, answer: Answer | null): [string, Answer][] {
	if (answer === null) return [];
	return [[id, answer]];
}

/**
 * Clef's answers by the ids they were asked under, each recommendation's two put back as
 * relationship-n and quality-n:
 *
 *   clefAnswers { timeline-match }, recommendationAnswers [{ relationship: {…}, quality: null }]
 *   → { timeline-match, relationship-1 }
 */
function joinAnswers({
	clefAnswers,
	recommendationAnswers,
}: Pick<LinkedinSummarySources, "clefAnswers" | "recommendationAnswers">) {
	const recommendations = recommendationAnswers.flatMap((answered, index) => [
		...listAnswer(QUESTION.relationship(index + 1), answered.relationship),
		...listAnswer(QUESTION.quality(index + 1), answered.quality),
	]);
	return { ...clefAnswers, ...Object.fromEntries(recommendations) };
}

/**
 * The message, for this candidate:
 *
 *   renderLinkedinSummaryMessage({ clefPrompt, clefQuestions, clefAnswers, … }) →
 *     # What the analysis read
 *     <sources>
 *     # Job …
 *     </sources>
 *     # What the analysis measured of the LinkedIn
 *     - gap: from 2021-04, to 2022-01, months 9
 *     # What the analysis found about the LinkedIn
 *     - Do the employers and dates on the candidate's LinkedIn agree with those on their CV …?
 *       Answer: consistent, 90% likely. …
 */
export function renderLinkedinSummaryMessage(sources: LinkedinSummarySources): string {
	return messageTemplate.render({
		clefPrompt: sources.clefPrompt,
		flags: sources.flags.map((raised) => ({
			name: raised.flag,
			details: Object.entries(raised.details).map(([name, value]) => ({ name, value })),
		})),
		findings: listFindings(sources.clefQuestions, joinAnswers(sources)),
	});
}
