import "server-only";

import type { ApplicationId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import { type Findings, readFindings } from "@/applications/analysis";
import { toLocale } from "@/i18n/config";

/**
 * What candidate analysis found of an application the caller has checked belongs to the
 * organization (models.applications.viewForOrg): these reads go by its id alone. Its summaries are
 * shown in the recruiter's language.
 */
export async function loadFindings(applicationId: ApplicationId): Promise<Findings> {
	const [analyses, score, summaries, locale] = await Promise.all([
		models.analyses.ofApplication(applicationId),
		models.scores.get(applicationId, "analysis"),
		models.summaries.ofApplication(applicationId),
		getLocale(),
	]);
	return readFindings({ analyses, score, summaries, locale: toLocale(locale) });
}
