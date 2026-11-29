import "server-only";

import type { ApplicationId, Locale } from "@xhire/common";
import { type Findings, readFindings } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";
import { cache } from "react";

import { toLocale } from "@/i18n/config";

/** The application's summaries, read once per request, as several tabs show them. */
export const readSummaries = cache((applicationId: ApplicationId) =>
	models.summaries.ofApplication(applicationId),
);

/**
 * What candidate analysis found of an application the caller has checked belongs to the
 * organization (models.applications.viewForOrg), its summaries in the recruiter's language, the
 * request's.
 */
export async function loadFindings(applicationId: ApplicationId): Promise<Findings> {
	return loadFindingsIn(applicationId, toLocale(await getLocale()));
}

/**
 * What candidate analysis found of an application the caller has checked belongs to the
 * organization, as loadFindings reads it, its summaries in `locale`: for the MCP tools, whose
 * clients tell no language through the request. These reads go by its id alone.
 */
export async function loadFindingsIn(
	applicationId: ApplicationId,
	locale: Locale,
): Promise<Findings> {
	const [analyses, score, summaries] = await Promise.all([
		models.analyses.ofApplication(applicationId),
		models.scores.get(applicationId, "analysis"),
		readSummaries(applicationId),
	]);
	return readFindings({ analyses, score, summaries, locale });
}
