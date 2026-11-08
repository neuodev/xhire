import { type ApplicationId, ApplicationIdSchema, JobIdSchema, route, safe } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { ADDRESSES, type Address, addressKey } from "@/components/applicants/application/address";
import { ApplicationAnalysis } from "@/components/applicants/application/analysis";
import { ApplicationAssessment } from "@/components/applicants/application/assessment";
import { OpenPanel } from "@/components/applicants/application/open";
import { ApplicationOverview } from "@/components/applicants/application/overview";
import { ApplicationPanel } from "@/components/applicants/application/panel";
import { ApplicationTabs } from "@/components/applicants/application/tabs";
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
import { loadFindings } from "@/server/analysis";
import { loadAssessmentRecord } from "@/server/assessments/report";
import { loadOverview } from "@/server/overview";
import { readPeople } from "@/server/people";
import { readReadme } from "@/server/technical/head";

/** The page's address: the job's id, then the application's. */
const ParamsSchema = z.strictObject({ id: JobIdSchema, applicationId: ApplicationIdSchema });

/**
 * The repository's README, once there is a submission to hold one; null without one, or when it
 * cannot be read, as the whole page waits on it and no other tab should fail with it.
 */
async function readSubmittedReadme(
	state: StageStates["assessment"],
	id: ApplicationId,
): Promise<string | null> {
	if (state !== "submitted" && state !== "evaluated") return null;
	const read = await safe(readReadme(id));
	if (read.errored()) return null;
	return read.unwrap();
}

/**
 * One application to one of the organization's jobs: its tabs and under them every part of it, all
 * read before the page is sent (its loading.tsx shows meanwhile), so the browser moves between them
 * without asking the server for anything (application/open.tsx). The overview is laid out as
 * Linear lays out an issue: the applicant's photo and name, each stage on a timeline and every flag
 * as the document, and beside it a rail of what they told us, the CV they sent among their links
 * (under the document on a narrow screen). The breadcrumb leads back to each level above. An application to another job is not found. In
 * development, the command palette (⌘K) inspects the application, moves it on to the assessment and
 * rewinds it there (dev/assessment.tsx), and switches to the candidate's account on it.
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

	/** Everything the tabs show, read together. */
	const scope = { orgId, applicationId, assessmentId: job.assessmentId };
	const [people, overview, findings, record, readme, t] = await Promise.all([
		readPeople([applicant.userId]),
		loadOverview(scope),
		loadFindings(applicationId),
		loadAssessmentRecord(scope),
		readSubmittedReadme(applicant.states.assessment, applicationId),
		getTranslations(),
	]);

	/** Who applied, from Clerk; null for a deleted account. */
	const person = people.get(applicant.userId) ?? null;
	const name = displayName(person, t("applicants.unnamed"));

	/** The CV they sent, opened in place. */
	const cv = { src: route("rApplicantCv", { id: job.id, applicationId }), name: applicant.cvName };

	/** A part of the application. */
	const panelOf = (address: Address) => (
		<ApplicationPanel
			address={address}
			states={applicant.states}
			overview={
				<Document
					properties={<ApplicantProperties applicant={applicant} person={person} cv={cv} />}
				>
					<ApplicantTitle person={person} name={name} />
					<ApplicationOverview
						ids={{ id: job.id, applicationId }}
						overview={overview}
						states={applicant.states}
					/>
				</Document>
			}
			analysis={(view) => (
				<ApplicationAnalysis
					view={view}
					findings={findings}
					reading={applicant.states.analysis === "reading"}
					links={applicant}
					cv={cv}
					asks={job.seniority}
				/>
			)}
			assessment={(view, state) => (
				<ApplicationAssessment
					view={view}
					state={state}
					record={record}
					readme={readme}
					head={route("rApplicantHead", { id: job.id, applicationId })}
				/>
			)}
		/>
	);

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
				states={applicant.states}
				readme={readme !== null}
			/>
			<OpenPanel
				panels={Object.fromEntries(
					ADDRESSES.map((address) => [addressKey(address), panelOf(address)]),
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
