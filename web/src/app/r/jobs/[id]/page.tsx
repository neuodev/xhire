import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { JobDraft } from "@/components/jobs/draft";
import { Overview } from "@/components/jobs/overview";
import { toJobForm } from "@/components/jobs/schema";
import { toLocale } from "@/i18n/config";

/** A job: a draft opens in the form with our agent beside it; a published one, read-only. */
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
	const { orgId } = await requireRecruiter();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) notFound();

	const [job, applicants] = await Promise.all([
		models.jobs.details(orgId, id.data),
		models.applications.countForJob(orgId, id.data),
	]);
	if (job === null) notFound();
	if (job.status !== "draft") return <Overview job={job} applicants={applicants} />;

	const budget = await models.budgets.get(orgId, job.id);
	if (budget === null) notFound();
	const locale = toLocale(await getLocale());
	const initial = toJobForm({ job, caps: budget.caps, locale });
	return <JobDraft jobId={job.id} initial={initial} isNew={false} />;
}
