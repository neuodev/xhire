import "server-only";

import type { ApplicationId } from "@xhire/common";
import { getLocale } from "next-intl/server";

import { summaryOf } from "@/applications/analysis";
import type { ScreeningRecord } from "@/applications/screening";
import { toLocale } from "@/i18n/config";
import { readSummaries } from "@/server/analysis";
import { loadInterview } from "@/server/overview";

/**
 * What the Screening tab shows of an application the caller has checked belongs to the organization
 * (models.applications.viewForOrg): these reads go by its id alone, its summary in the recruiter's
 * language. Null before the invitation.
 */
export async function loadScreening(applicationId: ApplicationId): Promise<ScreeningRecord | null> {
	const [record, summaries, locale] = await Promise.all([
		loadInterview(applicationId, "screening"),
		readSummaries(applicationId),
		getLocale(),
	]);
	if (record === null) return null;
	return { ...record, summary: summaryOf(summaries, "screening", toLocale(locale)) };
}
