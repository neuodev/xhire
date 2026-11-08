import {
	type ApplicationId,
	ApplicationIdSchema,
	type AssessmentId,
	JobIdSchema,
	type OrgId,
	route,
} from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { type ComponentProps, Suspense } from "react";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { type ApplicationIds, readAddress } from "@/components/applicants/application/address";
import {
	ApplicationAnalysis,
	ApplicationAnalysisSkeleton,
} from "@/components/applicants/application/analysis";
import {
	ApplicationOverview,
	ApplicationOverviewSkeleton,
} from "@/components/applicants/application/overview";
import { ApplicationPanel } from "@/components/applicants/application/panel";
import { ApplicationTabs } from "@/components/applicants/application/tabs";
import { displayName } from "@/components/applicants/person";
import { ApplicantProperties, ApplicantTitle } from "@/components/applicants/profile";
import { Document } from "@/components/common/document";
import type { SearchParams } from "@/components/common/query";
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
import { loadFindings } from "@/server/analysis";
import { loadOverview } from "@/server/overview";
import { readPeople } from "@/server/people";

/** The page's address: the job's id, then the application's. */
const ParamsSchema = z.strictObject({ id: JobIdSchema, applicationId: ApplicationIdSchema });

/**
 * The overview's timeline and flags, read only while its tab is open: the panel renders it for no
 * other, and the title and the rail beside it do not wait for it.
 */
async function OverviewBody({
	orgId,
	ids,
	assessmentId,
	states,
}: {
	orgId: OrgId;
	ids: ApplicationIds;
	assessmentId: AssessmentId | null;
	states: StageStates;
}) {
	const overview = await loadOverview({
		orgId,
		applicationId: ids.applicationId,
		assessmentId,
	});
	return <ApplicationOverview ids={ids} overview={overview} states={states} />;
}

/** The Analysis tab's view, read only while it is open. */
async function AnalysisBody({
	applicationId,
	...view
}: Omit<ComponentProps<typeof ApplicationAnalysis>, "findings"> & {
	applicationId: ApplicationId;
}) {
	const findings = await loadFindings(applicationId);
	return <ApplicationAnalysis {...view} findings={findings} />;
}

/**
 * One application to one of the organization's jobs: its tabs, the one open named by the address
 * (applicants/application/address.ts), and under them that tab's panel. The overview is laid out as
 * Linear lays out an issue: the applicant's photo and name, each stage on a timeline and every flag
 * as the document, and beside it a rail of what they told us, the CV they sent among their links
 * (under the document on a narrow screen). The breadcrumb leads back to each level above. An application to another job is not found. In
 * development, the command palette (⌘K) inspects the application, moves it on to the assessment and
 * rewinds it there (dev/assessment.tsx), and switches to the candidate's account on it.
 */
export default async function ApplicantPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string; applicationId: string }>;
	searchParams: Promise<SearchParams>;
}) {
	const { orgId } = await requireRecruiter();
	const ids = ParamsSchema.safeParse(await params);
	if (!ids.success) notFound();
	const { id, applicationId } = ids.data;
	const address = readAddress(await searchParams);

	const [job, applicant] = await Promise.all([
		models.jobs.readOrgJob(orgId, id),
		models.applications.viewForOrg({ orgId, jobId: id, id: applicationId }),
	]);
	if (job === null || applicant === null) notFound();

	/** Who applied, from Clerk; null for a deleted account. */
	const person = (await readPeople([applicant.userId])).get(applicant.userId) ?? null;
	const t = await getTranslations();
	const name = displayName(person, t("applicants.unnamed"));

	/** The CV they sent, opened in place. */
	const cv = { src: route("rApplicantCv", { id: job.id, applicationId }), name: applicant.cvName };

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
			<ApplicationTabs
				jobId={job.id}
				applicationId={applicationId}
				address={address}
				states={applicant.states}
			/>
			<ApplicationPanel
				address={address}
				states={applicant.states}
				current={applicant.progress.stage}
				overview={
					<Document
						properties={<ApplicantProperties applicant={applicant} person={person} cv={cv} />}
					>
						<ApplicantTitle person={person} name={name} />
						<Suspense fallback={<ApplicationOverviewSkeleton />}>
							<OverviewBody
								orgId={orgId}
								ids={{ id: job.id, applicationId }}
								assessmentId={job.assessmentId}
								states={applicant.states}
							/>
						</Suspense>
					</Document>
				}
				analysis={(view) => (
					<Suspense fallback={<ApplicationAnalysisSkeleton />}>
						<AnalysisBody
							applicationId={applicationId}
							view={view}
							reading={applicant.states.analysis === "reading"}
							links={applicant}
							cv={cv}
							asks={job.seniority}
						/>
					</Suspense>
				)}
			/>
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
