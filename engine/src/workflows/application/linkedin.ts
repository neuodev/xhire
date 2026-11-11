import { storage } from "@xhire/common";
import type { LinkedinReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import { type AnalyzedSource, spentOn } from "@/analysis/analyzed";
import type { CvDocument } from "@/cv/document";
import { flags } from "@/linkedin/flags";
import { answeredRecommendations, readRecommendations } from "@/linkedin/questions";
import {
	judgeLinkedin,
	parseAndSaveLinkedin,
	scrapeLinkedinPosts,
	scrapeLinkedinProfile,
} from "@/workflows/application/activities";

/**
 * Analyzing the candidate's LinkedIn: the activities read it and ask Clef about it, next to the
 * job and the CV; the workflow measures the findings itself, as they are pure. Nothing is
 * scored: the report holds Clef's answers and the findings, and the request Clef took goes
 * beside it, to record what it cost.
 *
 * The scrapes only fetch: parseAndSaveLinkedin reads what the actors returned, keeps it in D1 whole and
 * gives what analysis reads, so this workflow parses nothing on replay. It runs before Clef is
 * asked, so what was read is kept even when the judging fails.
 *
 *   no LinkedIn given           → skipped: no-linkedin
 *   a profile we cannot read    → skipped: unreadable
 *   otherwise                   → its last 5 posts, read and kept, then Clef, the findings
 *
 * Comments are not read for now, to spare their Apify items: the analysis goes on with none, as
 * for a candidate who wrote none. Reading them still works (scrapeLinkedinComments), for when
 * they are wanted again.
 */
export async function analyzeLinkedin(
	{ applicationId, brief, linkedinUsername, experienceYears }: Applicant,
	/** The CV they applied with, read; null when it cannot be. */
	cv: CvDocument | null,
): Promise<AnalyzedSource<LinkedinReport>> {
	if (linkedinUsername === null) return buildSkipped("no-linkedin");
	const item = await scrapeLinkedinProfile(linkedinUsername);
	if (item === null) return buildSkipped("unreadable");

	const postItems = await scrapeLinkedinPosts(linkedinUsername);
	const { profile, posts, comments } = await parseAndSaveLinkedin({
		applicationId,
		// The workflow's clock, which replays the same: when the actors had all answered.
		fetchedAt: Date.now(),
		profile: item,
		posts: postItems,
		// Comments are skipped for now, to spare their Apify items; scrapeLinkedinComments still
		// reads them, for when they are wanted again.
		comments: [],
	});
	const judgement = await judgeLinkedin({
		brief,
		profile,
		posts,
		comments,
		cv,
		files: storage.applications.analysis.prompts.linkedin.files(applicationId),
	});
	// The workflow's clock, which replays the same.
	const now = Date.now();
	const seniority = brief.seniority;
	const report: LinkedinReport = {
		skipped: null,
		flags: flags({ profile, posts, comments, seniority, experienceYears, now }),
		...answeredRecommendations(readRecommendations(profile), judgement.answers),
		prompt: judgement.prompt,
	};
	return { report, requests: spentOn("linkedin", judgement) };
}

/** A LinkedIn with nothing to report, and nothing spent: none given, or none we could read. */
function buildSkipped(
	skipped: NonNullable<LinkedinReport["skipped"]>,
): AnalyzedSource<LinkedinReport> {
	return {
		report: { skipped, flags: [], recommendations: [], answers: {}, prompt: null },
		requests: [],
	};
}
