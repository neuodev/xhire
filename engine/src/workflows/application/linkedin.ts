import type { Applicant } from "@/activities/application";
import { flags } from "@/linkedin/facts";
import { readRecommendations } from "@/linkedin/questions";
import { type Scored, scoreLinkedin, unscored } from "@/linkedin/score";
import {
	judgeLinkedin,
	scrapeLinkedinComments,
	scrapeLinkedinPosts,
	scrapeLinkedinProfile,
} from "@/workflows/application/activities";

/**
 * Screening the candidate's LinkedIn (docs/algorithm/linkedin.md): the activities read it and
 * ask Clef; the workflow measures the facts and adds up the score itself, as they are pure.
 *
 *   no LinkedIn given           → not enough signal: no-linkedin
 *   a profile we cannot read    → not enough signal: unreadable
 *   otherwise                   → posts and comments, then Clef, then the score
 */
export async function screenLinkedin({
	brief,
	linkedin,
	experienceYears,
}: Applicant): Promise<Scored> {
	if (linkedin === null) return unscored("no-linkedin");
	const profile = await scrapeLinkedinProfile(linkedin);
	if (profile === null) return unscored("unreadable");

	const [posts, comments] = await Promise.all([
		scrapeLinkedinPosts(linkedin),
		scrapeLinkedinComments(linkedin),
	]);
	const { answers, read } = await judgeLinkedin({ brief, profile, posts, comments });
	// The workflow's clock, which replays the same.
	const now = Date.now();
	const seniority = brief.seniority;
	return scoreLinkedin({
		profile,
		posts,
		comments,
		recommendations: readRecommendations(profile),
		seniority,
		answers,
		flags: flags({ profile, posts, comments, seniority, experienceYears, now }),
		read,
		now,
	});
}
