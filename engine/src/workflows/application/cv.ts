import { log } from "@temporalio/workflow";

import type { Applicant } from "@/activities/application";
import type { Judgement } from "@/clients/clef";
import { judgeCv, readCv } from "@/workflows/application/activities";

/**
 * Screening the candidate's CV: the activities read its PDF and ask Clef about it, against the
 * job. The score comes next; until then the run logs what Clef found.
 *
 *   a CV that cannot be read     → nothing to ask: null
 *   a CV with no text (a scan)   → nothing to ask: null
 *   otherwise                    → Clef's judgement
 */
export async function screenCv({ brief, cv }: Applicant): Promise<Judgement | null> {
	const document = await readCv(cv);
	if (document === null) {
		log.warn(
			"The CV cannot be read: broken, or locked with a password, from before uploads refused them",
		);
		return null;
	}
	const { pages, bytes, info, text } = document;
	if (text.length === 0) {
		log.info("The CV has no text: its pages are pictures", { pages, bytes, info });
		return null;
	}
	// The workflow's clock, which replays the same: the gap question counts up to today.
	const judgement = await judgeCv({ brief, document, now: Date.now() });
	log.info("Clef judged the CV", {
		pages,
		bytes,
		characters: text.length,
		info,
		answers: judgement.answers,
	});
	return judgement;
}
