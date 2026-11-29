import { choice, each, questions, render, when } from "@xhire/common";
import { LINKEDIN_QUESTIONS, type LinkedinReport } from "@xhire/db/schemas";

import type { CvDocument } from "@/cv/document";
import {
	ACTIVITY,
	MAX_RECOMMENDATIONS,
	PHOTO,
	QUALITY,
	RELATIONSHIPS,
	TIMELINE,
	TITLES,
} from "@/linkedin/criteria";
import type { Comment, Post, Profile, Recommendation } from "@/linkedin/profile";
import { linkedinPrompt } from "@/linkedin/state";

/**
 * The questions Clef answers about a profile, declared with @xhire/common's question builder.
 * Each is asked only when there is something to answer it from. The text Clef reads
 * (state.ts) numbers the recommendations to match the ids here, and holds the CV the two
 * comparisons read.
 */

/**
 * The ids the answers come back under: the profile's, which the recruiter's page and tools read
 * the report by (@xhire/db's LINKEDIN_QUESTIONS), then the nth recommendation's:
 *   QUESTION.timeline → "timeline-match";  QUESTION.relationship(1) → "relationship-1"
 */
export const QUESTION = {
	...LINKEDIN_QUESTIONS,
	relationship: (n: number) => `relationship-${n}`,
	quality: (n: number) => `quality-${n}`,
} as const;

/**
 * Whether there is a CV with text to compare the profile with: the timeline and titles are
 * asked only then.
 */
export const hasCv = ({ cv }: { cv: CvDocument | null }) => cv !== null && cv.text.length > 0;

/** Whether they posted or commented in the last year: activity is asked only then. */
export const isActive = ({
	posts,
	comments,
}: {
	posts: readonly Post[];
	comments: readonly Comment[];
}) => posts.length > 0 || comments.length > 0;

/**
 * The photo sent with the text, as a data URL; null when there is none or it could not be
 * fetched, and then the photo is not asked about.
 */
export const hasImage = ({ image }: { image: string | null }) => image !== null;

/** The recommendations Clef reads, at most MAX_RECOMMENDATIONS, in the profile's order. */
export function readRecommendations(profile: Profile): Recommendation[] {
	return profile.recommendations.slice(0, MAX_RECOMMENDATIONS);
}

type Answers = LinkedinReport["answers"];

/**
 * Clef's answers as the report keeps them: each recommendation with its two answers beside it
 * (the nth's relationship-n and quality-n, null when Clef gave none), and the profile's own
 * answers apart.
 *   recommendations [Hesham, Omar], answers { relationship-1, quality-1, relationship-2, photo }
 *   → recommendations [Hesham + relationship-1 + quality-1, Omar + relationship-2 + null],
 *     answers { photo }
 */
export function answeredRecommendations(
	recommendations: readonly Recommendation[],
	answers: Answers,
): Pick<LinkedinReport, "recommendations" | "answers"> {
	const ids = recommendations.flatMap((_, index) => [
		QUESTION.relationship(index + 1),
		QUESTION.quality(index + 1),
	]);
	return {
		recommendations: recommendations.map((recommendation, index) => ({
			...recommendation,
			relationship: answerTo(answers, QUESTION.relationship(index + 1)),
			quality: answerTo(answers, QUESTION.quality(index + 1)),
		})),
		answers: Object.fromEntries(Object.entries(answers).filter(([id]) => !ids.includes(id))),
	};
}

/** Clef's answer to the question; null when it gave none. */
function answerTo(answers: Answers, id: string): Answers[string] | null {
	const answer = answers[id];
	if (answer === undefined) return null;
	return answer;
}

const timeline = choice({
	id: QUESTION.timeline,
	instructions:
		"Do the employers and dates on the candidate's LinkedIn agree with those on their CV (@cv)?",
	options: TIMELINE,
});

const titles = choice({
	id: QUESTION.titles,
	instructions:
		"Do the role titles on the candidate's LinkedIn agree with those on their CV (@cv), role by role?",
	options: TITLES,
});

const activity = choice({
	id: QUESTION.activity,
	instructions:
		"What do the candidate's own posts and comments show of their knowledge of the job's field?",
	options: ACTIVITY,
});

const relationship = choice({
	id: "relationship-{n}",
	instructions:
		"Recommendation {n}: who was its writer to the candidate? Read it from the text, the writer's headline and the candidate's experience.",
	variables: { n: render.number() },
	options: RELATIONSHIPS,
});

const quality = choice({
	id: "quality-{n}",
	instructions: "Recommendation {n}: how specific is it, and how relevant to the job applied to?",
	variables: { n: render.number() },
	options: QUALITY,
});

const photo = choice({
	id: QUESTION.photo,
	instructions: "The image is the candidate's LinkedIn profile photo. How does it present them?",
	options: PHOTO,
});

/**
 * Everything Clef is asked about a profile:
 *   linkedinQuestions.render({ cv, posts, comments, recommendations, image })
 */
export const linkedinQuestions = questions(
	when(hasCv, timeline),
	when(hasCv, titles),
	when(isActive, activity),
	each("recommendations", relationship),
	each("recommendations", quality),
	when(hasImage, photo),
).about(linkedinPrompt);
