import { models } from "@xhire/db";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { toJobForm } from "@/components/jobs/schema";
import { Workspace } from "@/components/jobs/workspace";
import { toLocale } from "@/i18n/config";

// A job draft: the form, and our agent beside it.
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
	const { orgId } = await requireRecruiter();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) notFound();

	const job = await models.jobs.details(orgId, id.data);
	if (job === null || job.status !== "draft") notFound();

	return <Workspace jobId={job.id} initial={toJobForm(job, toLocale(await getLocale()))} />;
}
