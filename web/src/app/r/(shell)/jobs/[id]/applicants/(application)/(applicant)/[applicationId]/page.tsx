import { type InterviewKind, type OrgId, route } from "@xhire/common";
import type { Job, StageStates, ViewedApplicant } from "@xhire/db/schemas";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import {
	type Address,
	type AnalysisView,
	type ApplicationIds,
	type AssessmentView,
	addressKey,
	readAddress,
} from "@/components/applicants/application/address";
import { ApplicationAnalysis } from "@/components/applicants/application/analysis";
import { ApplicationAssessment } from "@/components/applicants/application/assessment";
import { OpenPart } from "@/components/applicants/application/open";
import { ApplicationOverview } from "@/components/applicants/application/overview";
import { ApplicationPanel } from "@/components/applicants/application/panel";
import { ApplicationScreening } from "@/components/applicants/application/screening";
import { ApplicationPartSkeleton } from "@/components/applicants/application/skeleton";
import { ApplicationTechnical } from "@/components/applicants/application/technical";
import { displayName } from "@/components/applicants/person";
import { ApplicantProperties, ApplicantTitle } from "@/components/applicants/profile";
import { Document } from "@/components/common/document";
import type { SearchParams } from "@/components/common/query";
import { loadFindings } from "@/server/analysis";
import { readApplicant, readPerson } from "@/server/applicant";
import { loadAssessmentRecord } from "@/server/assessments/report";
import { loadCall, loadTechnical } from "@/server/interview";
import { loadOverview } from "@/server/overview";
import { requireParams } from "@/server/params";

/**
 * One application to one of the organization's jobs, on the tab ?tab= asks for and its view
 * ?view= (address.ts), under the navbar and tabs of its layout. Only the open part's data is read,
 * in a boundary keyed by its address, so each part is a new boundary that shows its skeleton at
 * once, which loading.tsx does not do when only the query changes. Nothing is awaited here but the
 * address, for that skeleton to arrive before any of the data. The overview is laid out as Linear
 * lays out an issue: the applicant's photo and name, each stage on a timeline with its summary, and
 * every flag as the document, and beside it a rail of what they told us, the CV they sent among
 * their links (under the document on a narrow screen).
 */
export default async function ApplicationPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string; applicationId: string }>;
	searchParams: Promise<SearchParams>;
}) {
	const ids = await requireParams("rApplicant", params);
	const address = readAddress(await searchParams);
	const key = addressKey(address);
	return (
		<OpenPart key={key}>
			<Suspense key={key} fallback={<ApplicationPartSkeleton address={address} />}>
				<Part ids={ids} address={address} />
			</Suspense>
		</OpenPart>
	);
}

/** What every part reads the application by: the organization, its job, and the applicant. */
type Scope = { orgId: OrgId; job: Job; applicant: ViewedApplicant; ids: ApplicationIds };

/**
 * The part the address asks for (ApplicationPanel): only its own data is read, each part reading
 * it itself once it is the one shown.
 */
async function Part({ ids, address }: { ids: ApplicationIds; address: Address }) {
	const { orgId, job, applicant } = await readApplicant(ids.id, ids.applicationId);
	const scope: Scope = { orgId, job, applicant, ids };
	return (
		<ApplicationPanel
			address={address}
			states={applicant.states}
			overview={<OverviewPart scope={scope} />}
			analysis={(view) => <AnalysisPart scope={scope} view={view} />}
			screening={(state) => <ScreeningPart scope={scope} state={state} />}
			assessment={(view, state) => <AssessmentPart scope={scope} view={view} state={state} />}
			technical={(state) => <TechnicalPart scope={scope} state={state} />}
		/>
	);
}

/** The CV they sent, opened in place. */
function cvOf(scope: Scope) {
	return { src: route("rApplicantCv", scope.ids), name: scope.applicant.cvName };
}

/** Where the viewers download the submitted repository. */
function headOf(scope: Scope): string {
	return route("rApplicantHead", scope.ids);
}

/** Where the player reads an interview's final video. */
function videoOf(scope: Scope, kind: InterviewKind): string {
	return route("rApplicantVideo", { ...scope.ids, kind });
}

/** What the assessment's record reads it by: the organization, the application and its job's. */
function recordScope(scope: Scope) {
	return {
		orgId: scope.orgId,
		applicationId: scope.ids.applicationId,
		assessmentId: scope.job.assessmentId,
	};
}

/**
 * The overview: who applied, as the rail tells it, and each stage on a timeline with its summary,
 * as each stage's tab shows it, so every stage's record is read.
 */
async function OverviewPart({ scope }: { scope: Scope }) {
	const applicationId = scope.ids.applicationId;
	const [person, overview, findings, screening, record, technical, t] = await Promise.all([
		readPerson(scope.applicant.userId),
		loadOverview(recordScope(scope)),
		loadFindings(applicationId),
		loadCall(applicationId, "screening"),
		loadAssessmentRecord(recordScope(scope)),
		loadTechnical(applicationId),
		getTranslations(),
	]);

	/** Each stage's summary, as its tab shows it; null for a stage with none yet. */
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

	return (
		<Document
			properties={
				<ApplicantProperties applicant={scope.applicant} person={person} cv={cvOf(scope)} />
			}
		>
			<ApplicantTitle person={person} name={displayName(person, t("applicants.unnamed"))} />
			<ApplicationOverview
				ids={scope.ids}
				overview={overview}
				states={scope.applicant.states}
				summaries={summaries}
			/>
		</Document>
	);
}

/** What candidate analysis found, at one of its views. */
async function AnalysisPart({ scope, view }: { scope: Scope; view: AnalysisView }) {
	const findings = await loadFindings(scope.ids.applicationId);
	return (
		<ApplicationAnalysis
			view={view}
			findings={findings}
			reading={scope.applicant.states.analysis === "reading"}
			links={scope.applicant}
			cv={cvOf(scope)}
			asks={scope.job.seniority}
		/>
	);
}

/** The screening interview, once the applicant is in it. */
async function ScreeningPart({
	scope,
	state,
}: {
	scope: Scope;
	state: NonNullable<StageStates["screening"]>;
}) {
	const record = await loadCall(scope.ids.applicationId, "screening");
	return <ApplicationScreening state={state} record={record} video={videoOf(scope, "screening")} />;
}

/** The assessment, at one of its views, once the applicant is in it. */
async function AssessmentPart({
	scope,
	view,
	state,
}: {
	scope: Scope;
	view: AssessmentView;
	state: NonNullable<StageStates["assessment"]>;
}) {
	const record = await loadAssessmentRecord(recordScope(scope));
	return <ApplicationAssessment view={view} state={state} record={record} head={headOf(scope)} />;
}

/**
 * The technical interview, once the applicant is in it, and whether they submitted the
 * assessment, whose repository it reads.
 */
async function TechnicalPart({
	scope,
	state,
}: {
	scope: Scope;
	state: NonNullable<StageStates["technical"]>;
}) {
	const [technical, record] = await Promise.all([
		loadTechnical(scope.ids.applicationId),
		loadAssessmentRecord(recordScope(scope)),
	]);
	return (
		<ApplicationTechnical
			state={state}
			record={technical}
			video={videoOf(scope, "technical")}
			ids={scope.ids}
			head={headOf(scope)}
			submitted={record !== null && record.submission.submittedAt !== null}
		/>
	);
}
