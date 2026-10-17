"use server";

import { type OrgId, orNull, route } from "@xhire/common";
import { type ListedJob, type Missing, models } from "@xhire/db/worker";
import { notFound, redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { toCaps } from "@/components/budgets/schema";
import { type JobForm, JobFormSchema, toJobForm } from "@/components/jobs/schema";
import { toLocale } from "@/i18n/config";
import { resolveSkill } from "@/server/drafting";
import { jobLink } from "@/server/links";
import { type Connection, jobRoomConnection } from "@/server/livekit";

/**
 * The job server actions. Every export of a "use server" file is a public endpoint the browser
 * can call, so each re-checks the recruiter and finds the job within their organization, and
 * nothing else (no internal helper) is exported from here.
 */

async function findDraft(jobId: string) {
	const { orgId, userId } = await requireRecruiter();
	const id = z.uuid().safeParse(jobId);
	if (!id.success) notFound();
	const job = await models.jobs.get(orgId, id.data);
	if (job === null || job.status !== "draft") notFound();
	return { orgId, userId, job };
}

/**
 * The place an address field names: the one picked from its suggestions; else the listed or
 * organization's place with exactly that name; else the text, added as the organization's own
 * place. Null when the field is empty.
 */
async function resolveLocation(orgId: OrgId, location: JobForm["location"]) {
	if (location.picked !== null) return location.picked.id;
	const text = orNull(location.text);
	if (text === null) return null;
	const found = await models.locations.find(orgId, text);
	if (found !== null) return found.id;
	return (await models.locations.add(orgId, text)).id;
}

/** A skill on the form: a picked one by its id, typed text by the skill it means. */
async function resolveSkillEntry(orgId: OrgId, entry: JobForm["skills"][number]) {
	if ("typed" in entry) return resolveSkill(orgId, entry.typed);
	return entry.id;
}

/** A job as the jobs list shows it: with its skills, and its public link once published. */
export type JobRow = ListedJob & { link: string | null };

/** A page of the jobs list, and where the next page starts; null after the last. */
export type JobRows = { jobs: JobRow[]; next: string | null };

/**
 * A page of the recruiter's jobs, newest first: the first when `from` is null, else the page
 * starting at that job (the previous page's `next`).
 */
export async function listJobs(from: string | null): Promise<JobRows> {
	const { orgId } = await requireRecruiter();
	const start = z.uuid().nullable().parse(from);
	const page = await models.jobs.list({ orgId, from: start, limit: 20 });
	return { jobs: page.jobs.map(toRow), next: page.next };
}

function toRow(job: ListedJob): JobRow {
	if (job.status === "draft") return { ...job, link: null };
	return { ...job, link: jobLink(job.code) };
}

/** Starts a new job: an empty draft, which the recruiter fills in by hand or with our agent. */
export async function createJob(): Promise<void> {
	const { orgId, userId } = await requireRecruiter();
	const job = await models.jobs.create(orgId, userId);
	redirect(route("rJob", { id: job.id }));
}

/** The LiveKit connection for a draft's room. */
export async function connect(jobId: string): Promise<Connection> {
	const { orgId, userId, job } = await findDraft(jobId);
	// The agent opens the conversation in the language the recruiter is using the app in.
	const locale = toLocale(await getLocale());
	return jobRoomConnection(orgId, userId, job.id, locale);
}

/** The draft and its budget as saved now, e.g. after our agent changed them. */
export async function getDraft(jobId: string): Promise<JobForm> {
	const { orgId, job } = await findDraft(jobId);
	const [details, budget] = await Promise.all([
		models.jobs.details(orgId, job.id),
		models.budgets.get(orgId, job.id),
	]);
	if (details === null || budget === null) notFound();
	return toJobForm({ job: details, caps: budget.caps, locale: toLocale(await getLocale()) });
}

/**
 * Saves the whole draft in one transaction, then its budget's caps. Typed skills and an address
 * picked from no suggestion are resolved first: matched to what we have, or added as the
 * organization's own. Should the budget fail after the draft saved, the next save writes both.
 */
export async function saveDraft(jobId: string, values: JobForm): Promise<JobForm> {
	const { orgId, userId, job } = await findDraft(jobId);
	const form = JobFormSchema.parse(values);
	const [locationId, skillIds] = await Promise.all([
		resolveLocation(orgId, form.location),
		Promise.all(form.skills.map((entry) => resolveSkillEntry(orgId, entry))),
	]);

	const saved = await models.jobs.saveDraft({
		orgId,
		createdBy: userId,
		id: job.id,
		draft: {
			role: orNull(form.role),
			description: orNull(form.description),
			seniority: form.seniority,
			employmentType: form.employmentType,
			workplace: form.workplace,
			locationId,
			skillIds,
		},
	});
	if (!saved) notFound();
	await models.budgets.set({ orgId, jobId: job.id, caps: toCaps(form.budget) });
	return getDraft(job.id);
}

/**
 * Publishes a complete draft and returns its public link to share, or says what it still
 * lacks; nothing changes in that case.
 */
export async function publishJob(
	jobId: string,
): Promise<{ published: true; link: string } | { published: false; missing: Missing[] }> {
	const { orgId, job } = await findDraft(jobId);
	const result = await models.jobs.publish(orgId, job.id);
	if (result === null) notFound();
	if (!result.published) return { published: false, missing: result.missing };
	return { published: true, link: jobLink(result.job.code) };
}

// Closes an open job and shows it again. Any other job is not found.
export async function closeJob(jobId: string): Promise<void> {
	const { orgId } = await requireRecruiter();
	const id = z.uuid().safeParse(jobId);
	if (!id.success) notFound();
	if ((await models.jobs.close(orgId, id.data)) === null) notFound();
	redirect(route("rJob", { id: id.data }));
}
