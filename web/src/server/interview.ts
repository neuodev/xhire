import "server-only";

import type { ApplicationId, InterviewKind, Locale } from "@xhire/common";
import { summaryOf } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import type { CallRecord, TechnicalRecord } from "@/applications/interview";
import { toLocale } from "@/i18n/config";
import { readSummaries } from "@/server/analysis";
import { loadInterview } from "@/server/overview";

/**
 * What an interview's tab shows of an application the caller has checked belongs to the
 * organization (models.applications.viewForOrg), its summary in the recruiter's language, the
 * request's. Null before the invitation.
 */
export async function loadCall(
	applicationId: ApplicationId,
	kind: InterviewKind,
): Promise<CallRecord | null> {
	return loadCallIn({ applicationId, kind, locale: toLocale(await getLocale()) });
}

/**
 * What an interview's tab shows, as loadCall reads it, its summary in `locale`: for the MCP tools,
 * whose clients tell no language through the request. These reads go by the application's id alone.
 */
export async function loadCallIn({
	applicationId,
	kind,
	locale,
}: {
	applicationId: ApplicationId;
	kind: InterviewKind;
	locale: Locale;
}): Promise<CallRecord | null> {
	const [record, summaries] = await Promise.all([
		loadInterview(applicationId, kind),
		readSummaries(applicationId),
	]);
	if (record === null) return null;
	return { ...record, summary: summaryOf(summaries, kind, locale) };
}

/** What the Technical tab shows: the interview, and the coding question its job asks. */
export async function loadTechnical(applicationId: ApplicationId): Promise<TechnicalRecord | null> {
	const [record, question] = await Promise.all([
		loadCall(applicationId, "technical"),
		models.questions.ofApplication(applicationId),
	]);
	if (record === null) return null;
	return { ...record, question };
}
