import { ApplicationFailure } from "@temporalio/workflow";
import type { ApplicationId } from "@xhire/common";

import { VERSION as CV_VERSION } from "@/cv/criteria";
import { VERSION as GITHUB_VERSION } from "@/github/criteria";
import { VERSION as LINKEDIN_VERSION } from "@/linkedin/criteria";
import { VERSION as SCORE_VERSION, scoreAnalysis } from "@/scoring/analysis";
import {
	loadApplication,
	readCv,
	recordUsage,
	saveAnalysis,
	saveScore,
} from "@/workflows/application/activities";
import { analyzeCv } from "@/workflows/application/cv";
import { analyzeGithub } from "@/workflows/application/github";
import { analyzeLinkedin } from "@/workflows/application/linkedin";
import { usageRows } from "@/workflows/application/usage";

/**
 * The analysis phase: read the application and its CV, analyze each source, save each report, score
 * them, then record what each request to a model cost. Says whether the score raised a flag. The CV is
 * read first, in a second or two: Clef reads it on its own, and next to LinkedIn to compare the two.
 * GitHub is analyzed side by side with both, needing neither. A job with no level fails before
 * anything is read, and its charge is cancelled: one cannot be published without it, and the score
 * needs it.
 */
export async function analyze(applicationId: ApplicationId): Promise<boolean> {
	const applicant = await loadApplication(applicationId);
	const seniority = applicant.brief.seniority;
	if (seniority === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId}'s job has no seniority`,
			"SeniorityMissing",
		);
	const cv = await readCv(applicant.cvKey);
	const [linkedin, read, github] = await Promise.all([
		analyzeLinkedin(applicant, cv),
		analyzeCv(applicant, cv),
		analyzeGithub(applicant),
	]);
	// The workflow's clock, which replays the same.
	const now = Date.now();
	const createdAt = now;
	await Promise.all([
		saveAnalysis({
			applicationId,
			source: "linkedin",
			version: LINKEDIN_VERSION,
			report: linkedin.report,
			createdAt,
		}),
		saveAnalysis({
			applicationId,
			source: "cv",
			version: CV_VERSION,
			report: read.report,
			createdAt,
		}),
		saveAnalysis({
			applicationId,
			source: "github",
			version: GITHUB_VERSION,
			report: github.report,
			createdAt,
		}),
	]);
	const score = scoreAnalysis({
		cv: read.report,
		linkedin: linkedin.report,
		github: github.report,
		seniority,
	});
	await saveScore({
		applicationId,
		stage: "analysis",
		version: SCORE_VERSION,
		...score,
		createdAt,
	});
	const requests = [...linkedin.requests, ...read.requests, ...github.requests];
	await recordUsage(usageRows({ applicant, phase: "analysis", requests, now }));
	return score.flags.length > 0;
}
