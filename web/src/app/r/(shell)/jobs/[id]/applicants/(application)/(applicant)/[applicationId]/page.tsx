import { ApplicationIdSchema, type InterviewKind, JobIdSchema, route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { ADDRESSES, type Address, addressKey } from "@/components/applicants/application/address";
import { ApplicationAnalysis } from "@/components/applicants/application/analysis";
import { ApplicationAssessment } from "@/components/applicants/application/assessment";
import { OpenPanel } from "@/components/applicants/application/open";
import { ApplicationOverview } from "@/components/applicants/application/overview";
import { ApplicationPager } from "@/components/applicants/application/pager";
import { ApplicationPanel } from "@/components/applicants/application/panel";
import { ApplicationScreening } from "@/components/applicants/application/screening";
import { ApplicationTabs } from "@/components/applicants/application/tabs";
import { ApplicationTechnical } from "@/components/applicants/application/technical";
import { DISPLAY_COOKIE, readDisplay, stageOrderOf } from "@/components/applicants/display";
import { displayName } from "@/components/applicants/person";
import { ApplicantProperties, ApplicantTitle } from "@/components/applicants/profile";
import { parseListFilters } from "@/components/applicants/query";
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
import { loadAssessmentRecord } from "@/server/assessments/report";
import { loadCall, loadTechnical } from "@/server/interview";
import { loadOverview } from "@/server/overview";
import { readPeople } from "@/server/people";

/** The page's address: the job's id, then the application's. */
const ParamsSchema = z.strictObject({ id: JobIdSchema, applicationId: ApplicationIdSchema });

/**
 * One application to one of the organization's jobs: its tabs and under them every part of it, all
 * read before the page is sent (its loading.tsx shows meanwhile), so the browser moves between them
 * without asking the server for anything (application/open.tsx). The overview is laid out as
 * Linear lays out an issue: the applicant's photo and name, each stage on a timeline with its
 * summary, and every flag as the document, and beside it a rail of what they told us, the CV they sent among their links
 * (under the document on a narrow screen). The breadcrumb leads back to each level above, and the
 * pager on to the applicants around them, in the list's order and filters (the display's cookie and
 * the query's filters, never its tab). An application to another job is not found. In development,
 * the command palette (⌘K) inspects the application, moves it on to the assessment and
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

	const [job, applicant, places] = await Promise.all([
		models.jobs.readOrgJob(orgId, id),
		models.applications.viewForOrg({ orgId, jobId: id, id: applicationId }),
		models.applications.placesForJob(orgId, id),
	]);
	if (job === null || applicant === null) notFound();

	/** The list it was opened from: its filters, in the URL, as it reads them, and its display. */
	const filters = parseListFilters(await searchParams, places);
	const display = readDisplay((await cookies()).get(DISPLAY_COOKIE)?.value);

	/** Everything the tabs show, and the list's order for the pager, read together. */
	const scope = { orgId, applicationId, assessmentId: job.assessmentId };
	const [people, overview, findings, screening, record, technical, neighbours, t] =
		await Promise.all([
			readPeople([applicant.userId]),
			loadOverview(scope),
			loadFindings(applicationId),
			loadCall(applicationId, "screening"),
			loadAssessmentRecord(scope),
			loadTechnical(applicationId),
			models.applications.neighboursForJob({
				orgId,
				jobId: id,
				id: applicationId,
				filters,
				sort: display.sort,
				stages: stageOrderOf(display),
			}),
			getTranslations(),
		]);

	/** Who applied, from Clerk; null for a deleted account. */
	const person = people.get(applicant.userId) ?? null;
	const name = displayName(person, t("applicants.unnamed"));

	/** The CV they sent, opened in place. */
	const cv = { src: route("rApplicantCv", { id: job.id, applicationId }), name: applicant.cvName };

	/** Where the viewers download the submitted repository. */
	const head = route("rApplicantHead", { id: job.id, applicationId });

	/** Each stage's summary, as its tab shows it, for the overview. */
	const summaries = {
		analysis: {
			cv: findings.cv.summary,
			linkedin: findings.linkedin.summary,
			github: findings.github.summary,
		},
		screening: screening === null ? null : screening.summary,
		assessment: record === null ? null : record.summary,
		technical: technical === null ? null : technical.summary,
	};

	/** Where the player reads an interview's final video. */
	const videoOf = (kind: InterviewKind) =>
		route("rApplicantVideo", { id: job.id, applicationId, kind });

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
						summaries={summaries}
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
			screening={(state) => (
				<ApplicationScreening state={state} record={screening} video={videoOf("screening")} />
			)}
			assessment={(view, state) => (
				<ApplicationAssessment view={view} state={state} record={record} head={head} />
			)}
			technical={(state) => (
				<ApplicationTechnical
					state={state}
					record={technical}
					video={videoOf("technical")}
					ids={{ id: job.id, applicationId }}
					head={head}
					submitted={record !== null && record.submission.submittedAt !== null}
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
			>
				<ApplicationPager jobId={job.id} neighbours={neighbours} />
			</Navbar>
			<ApplicationTabs jobId={job.id} applicationId={applicationId} states={applicant.states} />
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
