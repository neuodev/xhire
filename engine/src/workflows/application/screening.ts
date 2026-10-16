import { log } from "@temporalio/workflow";

import type { CvDocument } from "@/cv/document";
import { VERSION } from "@/linkedin/criteria";
import { loadApplication, readCv, saveScreening } from "@/workflows/application/activities";
import { screenLinkedin } from "@/workflows/application/linkedin";

/**
 * The screening phase: read the application, screen each source, save each result. The CV is
 * read side by side with LinkedIn; its analysis comes next, and GitHub joins them later.
 */
export async function screen(applicationId: string): Promise<void> {
	const applicant = await loadApplication(applicationId);
	const [linkedin, cv] = await Promise.all([screenLinkedin(applicant), readCv(applicant.cv)]);
	noteCv(cv);
	await saveScreening({
		applicationId,
		source: "linkedin",
		version: VERSION,
		createdAt: Date.now(),
		...linkedin,
	});
}

/**
 * Logs what was read of the CV, until its analysis uses it: its size and pages, how much text,
 * and its info; never the text, which is the candidate's.
 */
function noteCv(cv: CvDocument | null): void {
	if (cv === null) {
		log.warn(
			"The CV cannot be read: broken, or locked with a password, from before uploads refused them",
		);
		return;
	}
	const { pages, bytes, info, text } = cv;
	log.info("Read the CV", { pages, bytes, characters: text.length, info });
}
