import { route } from "@xhire/common";
import { APPLICANT_SORTS } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { ApplicantList } from "@/components/applicants/list";
import { JobTabs } from "@/components/applicants/tabs";
import { jobTitle } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { jobLink } from "@/server/links";
import { readPeople } from "@/server/people";

/** ?sort= as one of APPLICANT_SORTS; anything else is the default, newest first. */
const SortSchema = z.enum(APPLICANT_SORTS).catch("newest");

/** The people who applied to a published job. A draft has none, so it is not found. */
export default async function ApplicantsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ sort?: string }>;
}) {
	const { orgId } = await requireRecruiter();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) notFound();
	const sort = SortSchema.parse((await searchParams).sort);
	const [job, applicants] = await Promise.all([
		models.jobs.get(orgId, id.data),
		models.applications.listForJob({ orgId, jobId: id.data, sort }),
	]);
	if (job === null || job.status === "draft") notFound();

	const people = await readPeople(applicants.map(({ userId }) => userId));
	const rows = applicants.map((applicant) => ({
		...applicant,
		person: people.get(applicant.userId) ?? null,
	}));
	const t = await getTranslations();
	const link = job.status === "open" ? jobLink(job.code) : null;

	return (
		<>
			<Navbar
				crumbs={[
					{ label: t("sidebar.jobs"), href: route("rJobs") },
					{ label: jobTitle(job.role, t("dashboard.untitled")) },
				]}
			/>
			<JobTabs
				jobId={job.id}
				count={rows.length}
				current="applicants"
				assessment={job.assessmentId !== null}
				question={job.questionId !== null}
			/>
			<section className="mx-auto w-full max-w-5xl px-8 py-8">
				<ApplicantList jobId={job.id} rows={rows} sort={sort} link={link} />
			</section>
		</>
	);
}
