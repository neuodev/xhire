import { VERSION as CV_VERSION } from "@/cv/criteria";
import { VERSION as LINKEDIN_VERSION } from "@/linkedin/criteria";
import { loadApplication, readCv, saveScreening } from "@/workflows/application/activities";
import { screenCv } from "@/workflows/application/cv";
import { screenLinkedin } from "@/workflows/application/linkedin";

/**
 * The screening phase: read the application and its CV, screen each source, save each report.
 * The CV is read first, in a second or two: Clef reads it on its own, and next to LinkedIn to
 * compare the two. GitHub joins them later.
 */
export async function screen(applicationId: string): Promise<void> {
	const applicant = await loadApplication(applicationId);
	const cv = await readCv(applicant.cv);
	const [linkedin, read] = await Promise.all([
		screenLinkedin(applicant, cv),
		screenCv(applicant, cv),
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
	]);
}
