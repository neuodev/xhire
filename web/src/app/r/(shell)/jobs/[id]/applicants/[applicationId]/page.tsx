import { ApplicationIdSchema, JobIdSchema, route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { displayName } from "@/components/applicants/person";
import { ApplicantProperties, ApplicantTitle } from "@/components/applicants/profile";
import { Document } from "@/components/common/document";
import { AdvanceCommand } from "@/components/dev/advance";
import { AssessmentCommand, RewindAssessmentCommand } from "@/components/dev/assessment";
import { Inspector } from "@/components/dev/inspector";
import { SideCommand } from "@/components/dev/side";
import {
	MoveToTechnicalInterviewCommand,
	RewindPreTechnicalPlanCommand,
} from "@/components/dev/technical";
import { jobTitle } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { readPeople } from "@/server/people";

/** The page's address: the job's id, then the application's. */
const ParamsSchema = z.strictObject({ id: JobIdSchema, applicationId: ApplicationIdSchema });

/**
 * One applicant to one of the organization's jobs, laid out as Linear lays out an issue: their
 * photo and name as the document, nothing under it yet, and beside it a rail of what they told us,
 * the CV they sent among their links (under the document on a narrow screen). The breadcrumb leads
 * back to each level above. An application to another job is not found. In development, the
 * command palette (⌘K) inspects the application, moves it on to the assessment and rewinds it
 * there (dev/assessment.tsx), and switches to the candidate's account on it.
 */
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
		models.jobs.readOrgJob(orgId, id),
		models.applications.viewForOrg({ orgId, jobId: id, id: applicationId }),
	]);
	if (job === null || applicant === null) notFound();

	/** Who applied, from Clerk; null for a deleted account. */
	const person = (await readPeople([applicant.userId])).get(applicant.userId) ?? null;
	const t = await getTranslations();
	const name = displayName(person, t("applicants.unnamed"));

	return (
		<>
			<Navbar
				crumbs={[
					{ label: t("sidebar.jobs"), href: route("rJobs") },
					{
						label: jobTitle(job.role, t("dashboard.untitled")),
						href: route("rJob", { id: job.id }),
					},
					{ label: t("applicants.tabs.applicants"), href: route("rApplicants", { id: job.id }) },
					{ label: name },
				]}
			/>
			<Document
				properties={
					<ApplicantProperties
						applicant={applicant}
						person={person}
						cv={{
							src: route("rApplicantCv", { id: job.id, applicationId }),
							name: applicant.cvName,
						}}
					/>
				}
			>
				<ApplicantTitle person={person} name={name} />
			</Document>
			<Inspector target={{ side: "recruiter", jobId: job.id, applicationId }} />
			<SideCommand target={{ side: "recruiter", jobId: job.id, applicationId }} />
			<AdvanceCommand target={{ side: "recruiter", jobId: job.id, applicationId }} />
			<AssessmentCommand target={{ side: "recruiter", jobId: job.id, applicationId }} />
			<RewindAssessmentCommand target={{ side: "recruiter", jobId: job.id, applicationId }} />
			<MoveToTechnicalInterviewCommand
				target={{ side: "recruiter", jobId: job.id, applicationId }}
			/>
			<RewindPreTechnicalPlanCommand target={{ side: "recruiter", jobId: job.id, applicationId }} />
		</>
	);
}
