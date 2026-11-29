import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { NewJob } from "@/components/jobs/create";
import { EmptyJobs, JobList } from "@/components/jobs/list";
import { Navbar } from "@/components/navbar";
import { type JobRows, listJobs } from "@/server/jobs";

/**
 * The organization's jobs, as a Linear list across the page, newest first, a page at a time (see
 * JobList), with the way to start a new one in the navbar; until there is one, the page introduces
 * the jobs instead, in the middle of the space under the navbar.
 */
export default async function DashboardPage() {
	await requireRecruiter();
	const t = await getTranslations("dashboard");
	const first = await listJobs(null);

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<NewJob size="sm" />
			</Navbar>
			<Jobs first={first} />
		</div>
	);
}

/** The jobs' list, or their introduction while the organization has none. */
function Jobs({
	first,
}: {
	/** The list's first page, read with the page. */
	first: JobRows;
}) {
	if (first.jobs.length === 0) return <EmptyJobs />;
	return <JobList initial={first} />;
}
