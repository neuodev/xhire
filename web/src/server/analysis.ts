import "server-only";

import type { ApplicationId } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { type Findings, readFindings } from "@/applications/analysis";

/**
 * What candidate analysis found of an application the caller has checked belongs to the
 * organization (models.applications.viewForOrg): these reads go by its id alone.
 */
export async function loadFindings(applicationId: ApplicationId): Promise<Findings> {
	const [analyses, score, summaries] = await Promise.all([
		models.analyses.ofApplication(applicationId),
		models.scores.get(applicationId, "analysis"),
		models.summaries.ofApplication(applicationId),
	]);
	return readFindings({ analyses, score, summaries });
}
