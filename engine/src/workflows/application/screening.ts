import { VERSION } from "@/linkedin/criteria";
import { loadApplication, saveScreening } from "@/workflows/application/activities";
import { screenCv } from "@/workflows/application/cv";
import { screenLinkedin } from "@/workflows/application/linkedin";

/**
 * The screening phase: read the application, screen each source, save each result. The CV and
 * LinkedIn are screened side by side; only LinkedIn is scored and saved so far, and GitHub
 * joins them later.
 */
export async function screen(applicationId: string): Promise<void> {
	const applicant = await loadApplication(applicationId);
	const [linkedin] = await Promise.all([screenLinkedin(applicant), screenCv(applicant)]);
	await saveScreening({
		applicationId,
		source: "linkedin",
		version: VERSION,
		createdAt: Date.now(),
		...linkedin,
	});
}
