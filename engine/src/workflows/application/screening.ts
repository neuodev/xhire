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
	saveScore,
	saveScreening,
} from "@/workflows/application/activities";
import { screenCv } from "@/workflows/application/cv";
import { screenGithub } from "@/workflows/application/github";
import { screenLinkedin } from "@/workflows/application/linkedin";
import { usageRows } from "@/workflows/application/usage";

/**
 * The screening phase: read the application and its CV, screen each source, save each report, score
 * them, then record what each request to a model cost. Says whether the score raised a flag. The CV is
 * read first, in a second or two: Clef reads it on its own, and next to LinkedIn to compare the two.
 * GitHub is screened side by side with both, needing neither. A job with no level fails before
 * anything is read, and its charge is cancelled: one cannot be published without it, and the score
 * needs it.
 */
export async function screen(applicationId: ApplicationId): Promise<boolean> {
	const applicant = await loadApplication(applicationId);
	const seniority = applicant.brief.seniority;
	if (seniority === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId}'s job has no seniority`,
			"SeniorityMissing",
		);
	const cv = await readCv(applicant.cv);
	const [linkedin, read, github] = await Promise.all([
		screenLinkedin(applicant, cv),
		screenCv(applicant, cv),
		screenGithub(applicant),
	]);
	// The workflow's clock, which replays the same.
	const now = Date.now();
	const createdAt = now;
	await Promise.all([
		saveScreening({
			applicationId,
			source: "linkedin",
			version: LINKEDIN_VERSION,
			report: linkedin.report,
			createdAt,
		}),
		saveScreening({
			applicationId,
			source: "cv",
			version: CV_VERSION,
			report: read.report,
			createdAt,
		}),
		saveScreening({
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
	const spent = [...linkedin.spent, ...read.spent, ...github.spent];
	await recordUsage(usageRows({ applicant, phase: "screening", spent, now }));
	return score.flags.length > 0;
}
