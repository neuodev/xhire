import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { JobDraft } from "@/components/jobs/draft";
import { Overview } from "@/components/jobs/overview";
import { DRAFT_TABS, toJobForm } from "@/components/jobs/schema";
import { toLocale } from "@/i18n/config";
import { getAssessment } from "@/server/assessments";

/** ?tab= as one of a draft's tabs; anything else opens the first. */
const DraftTabSchema = z.enum(DRAFT_TABS).catch("job");

/** ?tab= as one of a published job's tabs; anything else, or a tab the job lacks, opens the first. */
const PublishedTabSchema = z.enum(["overview", "assessment"]).catch("overview");

/**
 * A job: a draft opens in the form with our agent beside it, its assessment on a tab of its own;
 * a published one, read-only.
 */
export default async function JobPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ tab?: string }>;
}) {
	const { orgId } = await requireRecruiter();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) notFound();
	const { tab } = await searchParams;

	const [job, applicants] = await Promise.all([
		models.jobs.details(orgId, id.data),
		models.applications.countForJob(orgId, id.data),
	]);
	if (job === null) notFound();
	if (job.status !== "draft") {
		const assessment =
			job.assessmentId === null ? null : await models.assessments.get(orgId, job.assessmentId);
		return (
			<Overview
				job={job}
				applicants={applicants}
				assessment={assessment}
				tab={assessment === null ? "overview" : PublishedTabSchema.parse(tab)}
			/>
		);
	}

	const [budget, assessment] = await Promise.all([
		models.budgets.get(orgId, job.id),
		job.assessmentId === null ? null : getAssessment(job.assessmentId),
	]);
	if (budget === null) notFound();
	const locale = toLocale(await getLocale());
	return (
		<JobDraft
			jobId={job.id}
			initial={toJobForm({ job, caps: budget.caps, locale })}
			assessment={assessment}
			tab={DraftTabSchema.parse(tab)}
		/>
	);
}
