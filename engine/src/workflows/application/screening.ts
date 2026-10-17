import { VERSION as CV_VERSION } from "@/cv/criteria";
import { VERSION as GITHUB_VERSION } from "@/github/criteria";
import { VERSION as LINKEDIN_VERSION } from "@/linkedin/criteria";
import { loadApplication, readCv, saveScreening } from "@/workflows/application/activities";
import { screenCv } from "@/workflows/application/cv";
import { screenGithub } from "@/workflows/application/github";
import { screenLinkedin } from "@/workflows/application/linkedin";

/**
 * The screening phase: read the application and its CV, screen each source, save each report.
 * The CV is read first, in a second or two: Clef reads it on its own, and next to LinkedIn to
 * compare the two. GitHub is screened side by side with both, needing neither.
 */
export async function screen(applicationId: string): Promise<void> {
	const applicant = await loadApplication(applicationId);
	const cv = await readCv(applicant.cv);
	const [linkedin, read, github] = await Promise.all([
		screenLinkedin(applicant, cv),
		screenCv(applicant, cv),
		screenGithub(applicant),
	]);
	const createdAt = Date.now();
	await Promise.all([
		saveScreening({
			applicationId,
			source: "linkedin",
			version: LINKEDIN_VERSION,
			report: linkedin,
			createdAt,
		}),
		saveScreening({ applicationId, source: "cv", version: CV_VERSION, report: read, createdAt }),
		saveScreening({
			applicationId,
			source: "github",
			version: GITHUB_VERSION,
			report: github,
			createdAt,
		}),
	]);
}
