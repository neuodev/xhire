import { route } from "@xhire/common";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { ButtonLink } from "@/components/common/button";
import { JobList } from "@/components/jobs/list";
import { Navbar } from "@/components/navbar";
import { listJobs } from "@/server/jobs";

/**
 * The organization's jobs, newest first, a page at a time (see JobList), and the way to start
 * a new one: the new job's page, which saves nothing until something is written to it.
 */
export default async function DashboardPage() {
	await requireRecruiter();
	const t = await getTranslations("dashboard");
	const first = await listJobs(null);

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
				<header className="flex items-center justify-between gap-4">
					<h1 className="text-heading-lg text-ink">{t("title")}</h1>
					<ButtonLink href={route("rNewJob")} track="create-job">
						<Plus className="size-4" aria-hidden />
						{t("create")}
					</ButtonLink>
				</header>
				<JobList initial={first} />
			</section>
		</>
	);
}
