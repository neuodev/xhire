import { route } from "@xhire/common";
import { type ApplicationView, models, type Salary } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { useSalaryText } from "@/components/applications/salary";
import { callProgress, Timeline } from "@/components/applications/timeline";
import { ButtonLink } from "@/components/common/button";
import { Section } from "@/components/common/section";
import { jobTitle } from "@/components/jobs/overview";
import { Basics } from "@/components/jobs/row";
import { Navbar } from "@/components/navbar";

/**
 * One of the candidate's applications: the job it is for, named in a line (its title, then its
 * seniority, employment type and workplace) with the way back to the job's page, and where the
 * application stands, the screening call's invitation with it. Someone else's application, or an
 * id that names none, is not found.
 */
export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
	const { userId } = await requireCandidate();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) notFound();
	const application = await models.applications.view(userId, id.data);
	if (application === null) notFound();
	const interview = await models.interviews.ofApplication({
		applicationId: application.id,
		kind: "screening",
	});
	const call = callProgress(
		interview,
		Date.now(),
		route("cScreeningInterview", { id: application.id }),
	);

	const t = await getTranslations();
	const title = jobTitle(application.job.role, t("dashboard.untitled"));

	return (
		<>
			<Navbar
				crumbs={[
					{ label: t("applications.title"), href: route("cApplications") },
					{ label: title },
				]}
			/>
			<section className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 py-8">
				<Header title={title} application={application} />
				<Closed show={application.job.status === "closed"} />
				<Section title={t("application.where")}>
					<Timeline
						sent={{
							appliedAt: application.createdAt,
							cvId: application.cvId,
							cvName: application.cvName,
						}}
						call={call}
					/>
				</Section>
			</section>
		</>
	);
}

/** The job applied to: its title, its basics, the salary asked for, and the link to its page. */
async function Header({ title, application }: { title: string; application: ApplicationView }) {
	const t = await getTranslations("application");
	return (
		<header className="flex flex-wrap items-start justify-between gap-4">
			<div className="flex min-w-0 flex-col gap-1">
				<h1 className="text-heading-lg text-ink">
					<bdi>{title}</bdi>
				</h1>
				<Basics job={application.job} />
				<AskedSalary
					salary={{ salaryMin: application.salaryMin, salaryMax: application.salaryMax }}
				/>
			</div>
			<ButtonLink
				href={route("posting", { code: application.job.code })}
				variant="secondary"
				track="view-job"
			>
				{t("viewJob")}
			</ButtonLink>
		</header>
	);
}

/** The salary asked for, read-only: "Your expected salary: 20,000–30,000 EGP / month". */
function AskedSalary({ salary }: { salary: Salary }) {
	const t = useTranslations("application.salary");
	const text = useSalaryText(salary);
	return <p className="text-body-sm text-body">{t("asked", { salary: text })}</p>;
}

/** The job has stopped taking applications; the ones it took still go on. */
async function Closed({ show }: { show: boolean }) {
	const t = await getTranslations("posting");
	if (!show) return null;
	return <p className="text-body-md text-body">{t("closed")}</p>;
}
