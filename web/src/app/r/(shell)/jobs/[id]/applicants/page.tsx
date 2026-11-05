import { JobIdSchema, route } from "@xhire/common";
import { APPLICANT_SORTS } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { ApplicantList } from "@/components/applicants/list";
import { jobTitle } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { viewApplicants } from "@/server/applicants";
import { jobLink } from "@/server/links";

/** ?sort= as one of APPLICANT_SORTS; anything else is the default, newest first. */
const SortSchema = z.enum(APPLICANT_SORTS).catch("newest");

/**
 * The people who applied to a published job, by stage, under the job's tabs (ApplicantList):
 * each stage's first page, the rest read as the list scrolls. A draft has none, so it is not found.
 */
export default async function ApplicantsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ sort?: string }>;
}) {
	const { orgId } = await requireRecruiter();
	const id = JobIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const sort = SortSchema.parse((await searchParams).sort);
	const [job, view] = await Promise.all([
		models.jobs.readOrgJob(orgId, id.data),
		viewApplicants({ jobId: id.data, sort, query: "" }),
	]);
	if (job === null || job.status === "draft") notFound();
	const t = await getTranslations();
	const link = job.status === "open" ? jobLink(job.code) : null;

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar
				crumbs={[
					{ label: t("sidebar.jobs"), href: route("rJobs") },
					{
						label: jobTitle(job.role, t("dashboard.untitled")),
						href: route("rJob", { id: job.id }),
					},
				]}
			/>
			<ApplicantList jobId={job.id} initial={view} sort={sort} link={link} />
		</div>
	);
}
