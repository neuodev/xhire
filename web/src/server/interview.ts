import "server-only";

import type { ApplicationId, InterviewKind } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import { summaryOf } from "@/applications/analysis";
import type { CallRecord, TechnicalRecord } from "@/applications/interview";
import { toLocale } from "@/i18n/config";
import { readSummaries } from "@/server/analysis";
import { loadInterview } from "@/server/overview";

/**
 * What an interview's tab shows of an application the caller has checked belongs to the
 * organization (models.applications.viewForOrg): these reads go by its id alone, its summary in the
 * recruiter's language. Null before the invitation.
 */
export async function loadCall(
	applicationId: ApplicationId,
	kind: InterviewKind,
): Promise<CallRecord | null> {
	const [record, summaries, locale] = await Promise.all([
		loadInterview(applicationId, kind),
		readSummaries(applicationId),
		getLocale(),
	]);
	if (record === null) return null;
	return { ...record, summary: summaryOf(summaries, kind, toLocale(locale)) };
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
