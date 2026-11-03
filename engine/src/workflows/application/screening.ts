import type { ApplicationId } from "@xhire/common";

import { VERSION as CV_VERSION } from "@/cv/criteria";
import { VERSION as GITHUB_VERSION } from "@/github/criteria";
import { VERSION as LINKEDIN_VERSION } from "@/linkedin/criteria";
import {
	loadApplication,
	readCv,
	recordUsage,
	saveScreening,
} from "@/workflows/application/activities";
import { screenCv } from "@/workflows/application/cv";
import { screenGithub } from "@/workflows/application/github";
import { screenLinkedin } from "@/workflows/application/linkedin";
import { usageRows } from "@/workflows/application/usage";

/**
 * The screening phase: read the application and its CV, screen each source, save each report,
 * then record what each request to a model cost. The CV is read first, in a second or two:
 * Clef reads it on its own, and next to LinkedIn to compare the two. GitHub is screened side by
 * side with both, needing neither.
 */
export async function screen(applicationId: ApplicationId): Promise<void> {
	const applicant = await loadApplication(applicationId);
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
	const spent = [...linkedin.spent, ...read.spent, ...github.spent];
	await recordUsage(usageRows({ applicant, phase: "screening", spent, now }));
}
