import type { LinkedinReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import type { CvDocument } from "@/cv/document";
import { flags } from "@/linkedin/facts";
import { answeredRecommendations, readRecommendations } from "@/linkedin/questions";
import { promptKey } from "@/screening/prompts";
import { type Screened, spentOn } from "@/screening/screened";
import {
	judgeLinkedin,
	scrapeLinkedinComments,
	scrapeLinkedinPosts,
	scrapeLinkedinProfile,
} from "@/workflows/application/activities";

/**
 * Screening the candidate's LinkedIn: the activities read it and ask Clef about it, next to the
 * job and the CV; the workflow measures the findings itself, as they are pure. Nothing is
 * scored: the report holds Clef's answers and the findings, and the request Clef took goes
 * beside it, to record what it cost.
 *
 *   no LinkedIn given           → silence: no-linkedin
 *   a profile we cannot read    → silence: unreadable
 *   otherwise                   → posts and comments, then Clef, then the findings
 */
export async function screenLinkedin(
	{ applicationId, brief, linkedin, experienceYears }: Applicant,
	/** The CV they applied with, read; null when it cannot be. */
	cv: CvDocument | null,
): Promise<Screened<LinkedinReport>> {
	if (linkedin === null) return silenced("no-linkedin");
	const profile = await scrapeLinkedinProfile(linkedin);
	if (profile === null) return silenced("unreadable");

	const [posts, comments] = await Promise.all([
		scrapeLinkedinPosts(linkedin),
		scrapeLinkedinComments(linkedin),
	]);
	const judgement = await judgeLinkedin({
		brief,
		profile,
		posts,
		comments,
		cv,
		prompt: promptKey(applicationId, "linkedin"),
	});
	// The workflow's clock, which replays the same.
	const now = Date.now();
	const seniority = brief.seniority;
	const report: LinkedinReport = {
		silence: null,
		flags: flags({ profile, posts, comments, seniority, experienceYears, now }),
		...answeredRecommendations(readRecommendations(profile), judgement.answers),
		prompt: judgement.prompt,
	};
	return { report, spent: spentOn("linkedin", judgement) };
}

/** A LinkedIn with nothing to report, and nothing spent: none given, or none we could read. */
function silenced(silence: NonNullable<LinkedinReport["silence"]>): Screened<LinkedinReport> {
	return {
		report: { silence, flags: [], recommendations: [], answers: {}, prompt: null },
		spent: [],
	};
}
