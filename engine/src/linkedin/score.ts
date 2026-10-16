import type { LinkedinReport } from "@xhire/db/schemas";

import type { Answers } from "@/clients/clef";
import {
	ACCOMPLISHMENTS,
	ACTIVITY,
	LOW_EFFORT_PHOTO,
	MAX_SCORE,
	MIN_AVAILABLE_POINTS,
	QUALITY,
	RELEVANCE,
	relationships,
	type Spectrum,
	STABILITY,
	WEIGHTS,
} from "@/linkedin/criteria";
import { completeness, type Flag, medianStint, monthOf, stints } from "@/linkedin/facts";
import type { Comment, Post, Profile, Recommendation } from "@/linkedin/profile";
import { hasExperience, isActive, QUESTION } from "@/linkedin/questions";
import type { Seniority } from "@/screening/job";

/**
 * From facts and Clef's answers to the LinkedIn score and its report (docs/algorithm/
 * linkedin.md, "Adding up the score"). Pure, so the workflow runs it itself.
 */

type Criterion = LinkedinReport["criteria"][number];
type Silence = NonNullable<LinkedinReport["silence"]>;

/** What screening a LinkedIn found: a score out of 100, or null for not enough signal. */
export type Scored = { score: number | null; report: LinkedinReport };

/**
 * A choice answer as the share it earns: each option's share weighed by Clef's probability.
 * 60% sure of a 75% option and 40% of a 100% one: 0.6 × 0.75 + 0.4 × 1 = 0.85.
 */
export function share(probabilities: Record<string, number>, spectrum: Spectrum): number {
	return Object.entries(probabilities).reduce((total, [option, probability]) => {
		const known = spectrum[option];
		if (known === undefined) throw new Error(`Clef answered an unknown option: ${option}`);
		return total + probability * known.share;
	}, 0);
}

/** The option Clef found likeliest: what the recruiter reads as the finding. */
export function likeliest(probabilities: Record<string, number>): string {
	const best = Object.entries(probabilities)
		.sort(([, a], [, b]) => b - a)
		.at(0);
	if (best === undefined) throw new Error("Clef answered with no options");
	const [option] = best;
	return option;
}

/** The answer to a question Clef was asked; a missing one is a bug, not a low score. */
function answer(answers: Answers, id: string): Record<string, number> {
	const found = answers[id];
	if (found === undefined) throw new Error(`Clef's answers have no ${id}`);
	return found;
}

function judged(
	criterion: Criterion["criterion"],
	probabilities: Record<string, number>,
	spectrum: Spectrum,
): Criterion {
	return {
		criterion,
		weight: WEIGHTS[criterion],
		share: share(probabilities, spectrum),
		finding: likeliest(probabilities),
	};
}

/** Nothing to read, so its points leave the total instead of counting as none earned. */
function skipped(criterion: Criterion["criterion"]): Criterion {
	return { criterion, weight: WEIGHTS[criterion], share: null, finding: null };
}

/**
 * Job history stability, from the median months per employer (facts.ts, medianStint): the
 * STABILITY band holding it, in whole months, gives the share of the 15 points.
 *   stints of 10, 36 and 80 months → median 36 → "36-months-or-more": 100%, 15 points
 *   stints of 12 and 17 months     → median 14.5, so 14 → "9-to-14-months": 25%, 3.75 points
 *   one employer                   → no median → skipped
 */
function stability(median: number | null): Criterion {
	if (median === null) return skipped("stability");
	const months = Math.floor(median);
	const band = STABILITY.find(({ from, to }) => months >= from && months <= to);
	if (band === undefined) throw new Error(`No stability band holds ${months} months`);
	return {
		criterion: "stability",
		weight: WEIGHTS.stability,
		share: band.share,
		finding: band.finding,
	};
}

/** The six checks present, as a share: 4 of 6 is 67%. */
function complete(profile: Profile): Criterion {
	const { present, of } = completeness(profile);
	return {
		criterion: "completeness",
		weight: WEIGHTS.completeness,
		share: present / of,
		finding: `${present}-of-${of}`,
	};
}

/**
 * Each recommendation is worth its quality times the cap its writer's relationship sets.
 * Several add up, best first, each closing its worth of the gap left to 100%:
 *   two teammates' relevant ones, worth 60% each: 60%, then 60% + 0.6 × 40% = 84%.
 */
function recommended(
	read: readonly Recommendation[],
	answers: Answers,
	seniority: Seniority | null,
): { criterion: Criterion; recommendations: LinkedinReport["recommendations"] } {
	const caps = relationships(seniority);
	const recommendations = read.map(({ writer }, i) => {
		const relationship = answer(answers, QUESTION.relationship(i + 1));
		const quality = answer(answers, QUESTION.quality(i + 1));
		return {
			writer,
			relationship: likeliest(relationship),
			quality: likeliest(quality),
			worth: share(relationship, caps) * share(quality, QUALITY),
		};
	});
	if (recommendations.length === 0)
		return { criterion: skipped("recommendations"), recommendations };
	const earned = recommendations
		.map(({ worth }) => worth)
		.sort((a, b) => b - a)
		.reduce((total, worth) => total + worth * (1 - total), 0);
	return {
		criterion: {
			criterion: "recommendations",
			weight: WEIGHTS.recommendations,
			share: earned,
			finding: `${recommendations.length}-recommendations`,
		},
		recommendations,
	};
}

/**
 * Experience relevance and accomplishments; both skipped when the profile lists no experience,
 * which is what leaves a profile with only a name and a headline unscored: at most 30 points
 * available (completeness, recommendations, activity).
 */
function experience(profile: Profile, answers: Answers): Criterion[] {
	if (!hasExperience({ profile }))
		return [skipped("experience-relevance"), skipped("accomplishments")];
	return [
		judged("experience-relevance", answer(answers, QUESTION.relevance), RELEVANCE),
		judged("accomplishments", answer(answers, QUESTION.accomplishments), ACCOMPLISHMENTS),
	];
}

/** What their posts and comments show; skipped when they have neither. */
function activity(
	posts: readonly Post[],
	comments: readonly Comment[],
	answers: Answers,
): Criterion {
	if (!isActive({ posts, comments })) return skipped("activity");
	return judged("activity", answer(answers, QUESTION.activity), ACTIVITY);
}

/**
 * No photo, or one Clef is at least LOW_EFFORT_PHOTO sure is low-effort. A photo that could
 * not be sent to Clef raises nothing.
 */
function photoFlag(profile: Profile, answers: Answers): Flag[] {
	if (profile.photo === null) return [{ flag: "low-effort-photo", facts: { photo: "none" } }];
	const photo = answers[QUESTION.photo];
	if (photo === undefined) return [];
	const lowEffort = photo["low-effort"];
	if (lowEffort === undefined || lowEffort < LOW_EFFORT_PHOTO) return [];
	return [{ flag: "low-effort-photo", facts: { probability: lowEffort } }];
}

/**
 * The score: points earned out of points available, out of MAX_SCORE; null below
 * MIN_AVAILABLE_POINTS. 59.7 of 80 is 74.6%, so 75.
 */
export function total(criteria: readonly Criterion[]): number | null {
	const read = criteria.flatMap(({ weight, share }) => (share === null ? [] : [{ weight, share }]));
	const available = read.reduce((sum, { weight }) => sum + weight, 0);
	if (available < MIN_AVAILABLE_POINTS) return null;
	const earned = read.reduce((sum, { weight, share }) => sum + weight * share, 0);
	return Math.round((MAX_SCORE * earned) / available);
}

export function scoreLinkedin({
	profile,
	posts,
	comments,
	recommendations,
	seniority,
	answers,
	flags,
	read,
	now,
}: {
	profile: Profile;
	posts: readonly Post[];
	comments: readonly Comment[];
	/** The recommendations Clef was asked about (questions.ts). */
	recommendations: readonly Recommendation[];
	seniority: Seniority | null;
	answers: Answers;
	/** The flags our code raised (facts.ts). */
	flags: readonly Flag[];
	/** The text Clef read. */
	read: string;
	now: number;
}): Scored {
	const recommendation = recommended(recommendations, answers, seniority);
	const criteria = [
		...experience(profile, answers),
		stability(medianStint(stints(profile.positions, monthOf(now)))),
		complete(profile),
		recommendation.criterion,
		activity(posts, comments, answers),
	];
	const score = total(criteria);
	const silence: Silence | null = score === null ? "too-little" : null;
	return {
		score,
		report: {
			silence,
			criteria,
			flags: [...flags, ...photoFlag(profile, answers)],
			recommendations: recommendation.recommendations,
			answers,
			read,
		},
	};
}

/** A LinkedIn with nothing to score: none given, or none we could read. */
export function unscored(silence: Extract<Silence, "no-linkedin" | "unreadable">): Scored {
	return {
		score: null,
		report: { silence, criteria: [], flags: [], recommendations: [], answers: {}, read: "" },
	};
}
