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
import { jobLink } from "@/server/links";
import { readPeople } from "@/server/people";

/** ?sort= as one of APPLICANT_SORTS; anything else is the default, newest first. */
const SortSchema = z.enum(APPLICANT_SORTS).catch("newest");

/**
 * The people who applied to a published job, as a Linear list across the panel under the job's
 * tabs (ApplicantList). A draft has none, so it is not found.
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
	const [job, applicants] = await Promise.all([
		models.jobs.readOrgJob(orgId, id.data),
		models.applications.listForJob({ orgId, jobId: id.data, sort }),
	]);
	if (job === null || job.status === "draft") notFound();

	/** Each applicant beside who they are, from Clerk; null for a deleted account. */
	const people = await readPeople(applicants.map(({ userId }) => userId));
	const rows = applicants.map((applicant) => ({
		...applicant,
		person: people.get(applicant.userId) ?? null,
	}));
	const t = await getTranslations();
	const link = job.status === "open" ? jobLink(job.code) : null;

	return (
		<div className="flex min-h-full flex-col">
			<Navbar
				crumbs={[
					{ label: t("sidebar.jobs"), href: route("rJobs") },
					{ label: jobTitle(job.role, t("dashboard.untitled")) },
				]}
			/>
			<ApplicantList
				job={{
					id: job.id,
					assessment: job.assessmentId !== null,
					question: job.questionId !== null,
				}}
				rows={rows}
				sort={sort}
				link={link}
			/>
		</div>
	);
}
