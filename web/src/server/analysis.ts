import "server-only";

import type { ApplicationId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";
import { cache } from "react";

import { type Findings, readFindings } from "@/applications/analysis";
import { toLocale } from "@/i18n/config";

/** The application's summaries, read once per request, as several tabs show them. */
export const readSummaries = cache((applicationId: ApplicationId) =>
	models.summaries.ofApplication(applicationId),
);

/**
 * What candidate analysis found of an application the caller has checked belongs to the
 * organization (models.applications.viewForOrg): these reads go by its id alone. Its summaries are
 * shown in the recruiter's language.
 */
export async function loadFindings(applicationId: ApplicationId): Promise<Findings> {
	const [analyses, score, summaries, locale] = await Promise.all([
		models.analyses.ofApplication(applicationId),
		models.scores.get(applicationId, "analysis"),
		readSummaries(applicationId),
		getLocale(),
	]);
	return readFindings({ analyses, score, summaries, locale: toLocale(locale) });
}
