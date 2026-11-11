/**
 * What Haiku reads to summarise the LinkedIn: the job, what our code measured of the profile
 * (linkedin/flags.ts), then what reading it found (linkedin/questions.ts), each finding with what its
 * answer means.
 *
 * - `linkedinSummaryInstructions`, the system prompt: every summary's rules, and the LinkedIn's own.
 * - `renderLinkedinSummaryMessage`, the message: the job, the flags, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { LinkedinReport } from "@xhire/db/schemas";

import { QUESTION } from "@/linkedin/questions";
import { buildJobValues, type JobBrief, jobSection } from "@/shared/job";
import {
	buildSummarySchema,
	finding,
	identity,
	languageRules,
	listFindings,
	messageRules,
	summaryRules,
} from "@/summary/shared";

/** The LinkedIn's own rules. */
const linkedinRules = section({
	title: "The LinkedIn",
	body: `
		- A profile is what the candidate says about themselves: report it as theirs, not as fact.
		- Name the CV only where the findings compare the profile with it.
		- Of the photo, say only how it presents the candidate, never how they look.
	`,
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

/** The flags our code raised from the profile's own dates and counts. */
const linkedinFlags = section({
	title: "What the analysis measured of the LinkedIn",
	body: "{flags}",
	variables: { flags: render.array(flag, "(no flags)") },
});

/** What Clef found about the LinkedIn, each finding with what its answer means. */
const linkedinFindings = section({
	title: "What the analysis found about the LinkedIn",
	body: "{findings}",
	variables: { findings: render.array(finding, "(nothing)") },
});

/**
 * The system prompt, the same for every candidate, so it is cached:
 *   # The message, # The LinkedIn, # The summary, # Languages
 */
export const linkedinSummaryInstructions = prompt(
	identity,
	messageRules,
	linkedinRules,
	summaryRules,
	languageRules,
);

/**
 * The message:
 *   # Job, # What the analysis measured of the LinkedIn, # What the analysis found about the LinkedIn
 */
const linkedinSummaryMessage = prompt(jobSection, linkedinFlags, linkedinFindings);

/** The schema Haiku answers in: every summary's, and the LinkedIn's own rules. */
export const LinkedinSummarySchema = buildSummarySchema({
	attributed: check(
		"Does the summary report what the profile says as the candidate's claims, not as fact?",
	),
	compared: check(
		"Does the summary name the CV only where a finding compares the profile with it?",
	),
	fair: check(
		"Does the summary say nothing of how the candidate looks, only how their photo presents them?",
	),
});

/** What Clef answered about one recommendation, null for a question it gave no answer. */
type RecommendationAnswers = Pick<
	LinkedinReport["recommendations"][number],
	"relationship" | "quality"
>;

/** Everything the message is made of, besides the job. */
export type LinkedinSummarySources = {
	/** The questions Clef was asked about the profile. */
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
}: Pick<LinkedinSummarySources, "clefAnswers" | "recommendationAnswers">): Record<string, Answer> {
	const recommendations = recommendationAnswers.flatMap((answered, index) => [
		...listAnswer(QUESTION.relationship(index + 1), answered.relationship),
		...listAnswer(QUESTION.quality(index + 1), answered.quality),
	]);
	return { ...clefAnswers, ...Object.fromEntries(recommendations) };
}

/**
 * The message, for this candidate and the job they applied to:
 *
 *   renderLinkedinSummaryMessage(job, { clefQuestions, clefAnswers, … }) →
 *     # Job
 *     The job the candidate applied to. …
 *     # What the analysis measured of the LinkedIn
 *     - gap: from 2021-04, to 2022-01, months 9
 *     # What the analysis found about the LinkedIn
 *     - Do the employers and dates on the candidate's LinkedIn agree with those on their CV …?
 *       Answer: consistent, 90% likely. …
 */
export function renderLinkedinSummaryMessage(
	job: JobBrief,
	sources: LinkedinSummarySources,
): string {
	return linkedinSummaryMessage.render({
		...buildJobValues(job),
		flags: sources.flags.map((raised) => ({
			name: raised.flag,
			details: Object.entries(raised.details).map(([name, value]) => ({ name, value })),
		})),
		findings: listFindings(sources.clefQuestions, joinAnswers(sources)),
	});
}
