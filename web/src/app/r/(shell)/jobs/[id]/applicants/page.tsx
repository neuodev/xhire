import { JobIdSchema, route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { DISPLAY_COOKIE, groupingOf, readDisplay } from "@/components/applicants/display";
import { ApplicantList } from "@/components/applicants/list";
import { jobTitle } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { viewApplicants } from "@/server/applicants";
import { jobLink } from "@/server/links";

/**
 * The people who applied to a published job, under the job's tabs (ApplicantList), in the display
 * the recruiter left (its cookie), as a list or a board: the first page of each stage, or of them
 * all ungrouped, the rest read as the list or a column scrolls. A draft has none, so it is not found.
 * The list scrolls the page; a board (data-board) fixes the page to the panel's height instead, so
 * its columns scroll on their own.
 */
export default async function ApplicantsPage({ params }: { params: Promise<{ id: string }> }) {
	const { orgId } = await requireRecruiter();
	const id = JobIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const display = readDisplay((await cookies()).get(DISPLAY_COOKIE)?.value);
	const [job, view] = await Promise.all([
		models.jobs.readOrgJob(orgId, id.data),
		viewApplicants({
			jobId: id.data,
			grouping: groupingOf(display),
			sort: display.sort,
			query: "",
		}),
	]);
	if (job === null || job.status === "draft") notFound();
	const t = await getTranslations();
	const link = job.status === "open" ? jobLink(job.code) : null;

	return (
		<div className="flex min-h-full shrink-0 flex-col has-data-board:h-full">
			<Navbar
				crumbs={[
					{ label: t("sidebar.jobs"), href: route("rJobs") },
					{
						label: jobTitle(job.role, t("dashboard.untitled")),
						href: route("rJob", { id: job.id }),
					},
				]}
			/>
			<ApplicantList jobId={job.id} initial={view} display={display} link={link} />
		</div>
	);
}
