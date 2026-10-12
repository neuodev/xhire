import { VERSION } from "@/linkedin/criteria";
import { loadApplication, saveScreening } from "@/workflows/application/activities";
import { screenLinkedin } from "@/workflows/application/linkedin";

/**
 * The screening phase: read the application, screen each source, save each result. LinkedIn
 * is the only source so far; the CV and GitHub join it here, screened side by side.
 */
export async function screen(applicationId: string): Promise<void> {
	const applicant = await loadApplication(applicationId);
	const linkedin = await screenLinkedin(applicant);
	await saveScreening({
		applicationId,
		source: "linkedin",
		version: VERSION,
		createdAt: Date.now(),
		...linkedin,
	});
}
