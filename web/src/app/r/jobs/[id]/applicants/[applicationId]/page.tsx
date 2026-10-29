import { route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { displayName } from "@/components/applicants/person";
import { Profile } from "@/components/applicants/profile";
import { Inspector } from "@/components/dev/inspector";
import { jobTitle, Skills } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { readPeople } from "@/server/people";

const ParamsSchema = z.strictObject({ id: z.uuid(), applicationId: z.uuid() });

// One applicant to one of the organization's jobs: their profile beside their skills (stacked
// on a phone, profile first). The CV they sent is an icon among their links, opening over the
// page only when asked for. An application to another job is not found.
export default async function ApplicantPage({
	params,
}: {
	params: Promise<{ id: string; applicationId: string }>;
}) {
	const { orgId } = await requireRecruiter();
	const ids = ParamsSchema.safeParse(await params);
	if (!ids.success) notFound();
	const { id, applicationId } = ids.data;

	const [job, applicant] = await Promise.all([
		models.jobs.get(orgId, id),
		models.applications.viewForOrg({ orgId, jobId: id, id: applicationId }),
	]);
	if (job === null || applicant === null) notFound();

	const person = (await readPeople([applicant.userId])).get(applicant.userId) ?? null;
	const t = await getTranslations();
	const name = displayName(person, t("applicants.unnamed"));
	const applicants = route("rApplicants", { id: job.id });

	return (
		<>
			<Navbar
				crumbs={[
					{ label: t("sidebar.jobs"), href: route("rJobs") },
					{ label: jobTitle(job.role, t("dashboard.untitled")), href: applicants },
					{ label: name },
				]}
			/>
			<section className="mx-auto grid w-full max-w-5xl gap-6 px-8 py-8 lg:grid-cols-2 lg:items-start">
				<Link
					href={applicants}
					data-track="back-to-applicants"
					className="flex w-fit items-center gap-1 text-body-md text-body hover:text-ink lg:col-span-2"
				>
					<ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden />
					{t("applicants.back")}
				</Link>
				<Profile
					applicant={applicant}
					person={person}
					name={name}
					cv={{
						src: route("rApplicantCv", { id: job.id, applicationId }),
						name: applicant.cvName,
					}}
				/>
				<Skills skills={applicant.skills} />
			</section>
			<Inspector target={{ side: "recruiter", jobId: job.id, applicationId }} />
		</>
	);
}
