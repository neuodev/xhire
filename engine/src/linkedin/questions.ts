import { choice, each, questions, render, when } from "@xhire/common";

import {
	ACCOMPLISHMENTS,
	ACTIVITY,
	descriptions,
	MAX_RECOMMENDATIONS,
	PHOTO,
	QUALITY,
	RELATIONSHIPS,
	RELEVANCE,
} from "@/linkedin/criteria";
import type { Comment, Post, Profile, Recommendation } from "@/linkedin/profile";

/**
 * The questions Clef answers about a profile (docs/algorithm/linkedin.md, "What Clef judges"),
 * declared with @xhire/common's question builder. Clef reads the options' descriptions,
 * never their shares. The text it reads (state.ts) numbers the recommendations to match the
 * ids here.
 */

/** The ids score.ts reads the answers by: relationship-1, quality-1, … */
export const QUESTION = {
	relevance: "experience-relevance",
	accomplishments: "accomplishments",
	activity: "activity",
	photo: "photo",
	relationship: (n: number) => `relationship-${n}`,
	quality: (n: number) => `quality-${n}`,
} as const;

/**
 * Whether the profile lists any experience: relevance and accomplishments are asked only then,
 * and skipped otherwise rather than scored low (score.ts reads this too).
 */
export const hasExperience = ({ profile }: { profile: Profile }) => profile.positions.length > 0;

/**
 * Whether they posted or commented in the last year: activity is asked only then, and skipped
 * otherwise rather than scored low (score.ts reads this too).
 */
export const isActive = ({
	posts,
	comments,
}: {
	posts: readonly Post[];
	comments: readonly Comment[];
}) => posts.length > 0 || comments.length > 0;

/**
 * The photo sent with the text, as a data URL; null when there is none or it could not be
 * fetched, and then the photo is not judged.
 */
export const hasImage = ({ image }: { image: string | null }) => image !== null;

/** The recommendations Clef reads, at most MAX_RECOMMENDATIONS, in the profile's order. */
export function readRecommendations(profile: Profile): Recommendation[] {
	return profile.recommendations.slice(0, MAX_RECOMMENDATIONS);
}

const relevance = choice({
	id: QUESTION.relevance,
	instructions:
		"How close is the candidate's experience, on their LinkedIn, to the job they applied to (# Job)?",
	options: descriptions(RELEVANCE),
});

const accomplishments = choice({
	id: QUESTION.accomplishments,
	instructions:
		"How clearly do the candidate's roles state what they accomplished, not just what they did?",
	options: descriptions(ACCOMPLISHMENTS),
});

const activity = choice({
	id: QUESTION.activity,
	instructions:
		"What do the candidate's own posts and comments show of their knowledge of the job's field?",
	options: descriptions(ACTIVITY),
});

const relationship = choice({
	id: "relationship-{n}",
	instructions:
		"Recommendation {n}: who was its writer to the candidate? Read it from the text, the writer's headline and the candidate's experience.",
	variables: { n: render.number() },
	options: descriptions(RELATIONSHIPS),
});

const quality = choice({
	id: "quality-{n}",
	instructions: "Recommendation {n}: how specific is it, and how relevant to the job applied to?",
	variables: { n: render.number() },
	options: descriptions(QUALITY),
});

const photo = choice({
	id: QUESTION.photo,
	instructions: "The image is the candidate's LinkedIn profile photo. How does it present them?",
	options: descriptions(PHOTO),
});

/**
 * Everything Clef is asked about a profile:
 *   linkedinQuestions.render({ profile, posts, comments, recommendations, image })
 */
export const linkedinQuestions = questions(
	when(hasExperience, relevance),
	when(hasExperience, accomplishments),
	when(isActive, activity),
	each("recommendations", relationship),
	each("recommendations", quality),
	when(hasImage, photo),
);
