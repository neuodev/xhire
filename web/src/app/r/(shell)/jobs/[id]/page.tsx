import { JobIdSchema, type OrgId } from "@xhire/common";
import { type JobDetails, models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { AssessmentDocument } from "@/components/assessments/document";
import { JobDraft } from "@/components/jobs/draft";
import { JobView, Overview } from "@/components/jobs/overview";
import {
	DRAFT_TABS,
	type PublishedTab,
	PublishedTabSchema,
	toJobForm,
} from "@/components/jobs/schema";
import { PublishedTabSkeleton } from "@/components/jobs/skeleton";
import { QuestionDocument } from "@/components/questions/document";
import { solutionOf } from "@/components/questions/languages";
import { toLocale } from "@/i18n/config";
import { getAssessment } from "@/server/assessments";
import { solutionLanguage, viewOf } from "@/server/questions/view";

/** ?tab= as one of a draft's tabs; anything else opens the first. */
const DraftTabSchema = z.enum(DRAFT_TABS).catch("job");

/**
 * A job: a draft opens in the form with our agent beside it, its assessment and its technical
 * question on tabs of their own; a published one, read-only, its tabs read from the address.
 */
export default async function JobPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ tab?: string }>;
}) {
	const { orgId } = await requireRecruiter();
	const id = JobIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const { tab } = await searchParams;
	const job = await models.jobs.readOrgJobDetails(orgId, id.data);
	if (job === null) notFound();
	if (job.status === "draft") return <Draft orgId={orgId} job={job} tab={tab} />;
	return <Published orgId={orgId} job={job} tab={PublishedTabSchema.parse(tab)} />;
}

/**
 * A published job on the tab ?tab= asks for. Only the open tab's data is read, in a boundary keyed
 * by the tab, so each tab is a new boundary that shows its skeleton at once, which `loading.tsx`
 * does not do when only the query changes.
 */
async function Published({
	orgId,
	job,
	tab,
}: {
	orgId: OrgId;
	job: JobDetails;
	tab: PublishedTab;
}) {
	const applicants = await models.applications.countForJob(orgId, job.id);
	return (
		<Overview job={job} applicants={applicants} tab={tab}>
			<Suspense key={tab} fallback={<PublishedTabSkeleton tab={tab} />}>
				<OpenTab orgId={orgId} job={job} tab={tab} />
			</Suspense>
		</Overview>
	);
}

/** The published job's tab asked for. */
function OpenTab({ orgId, job, tab }: { orgId: OrgId; job: JobDetails; tab: PublishedTab }) {
	if (tab === "assessment") return <AssessmentTab orgId={orgId} job={job} />;
	if (tab === "question") return <QuestionTab orgId={orgId} job={job} />;
	return <JobView job={job} />;
}

/** The assessment publishing required of the job. */
async function AssessmentTab({ orgId, job }: { orgId: OrgId; job: JobDetails }) {
	const assessment = await models.assessments.readOrgAssessment(orgId, required(job.assessmentId));
	return <AssessmentDocument assessment={required(assessment)} />;
}

/**
 * The technical question publishing required of the job, its solution in the language last
 * picked.
 */
async function QuestionTab({ orgId, job }: { orgId: OrgId; job: JobDetails }) {
	const [question, language] = await Promise.all([
		models.questions.get(orgId, required(job.questionId)),
		solutionLanguage(),
	]);
	const asked = required(question);
	return (
		<QuestionDocument
			question={viewOf(asked)}
			language={language}
			solution={solutionOf(asked, language)}
		/>
	);
}

/** A draft in its form, on the tab ?tab= asks for; its assessment and question may be unset. */
async function Draft({
	orgId,
	job,
	tab,
}: {
	orgId: OrgId;
	job: JobDetails;
	tab: string | undefined;
}) {
	const [budget, assessment, question, language, locale] = await Promise.all([
		models.budgets.readOrgJobBudget(orgId, job.id),
		job.assessmentId === null ? null : getAssessment(job.assessmentId),
		asked(orgId, job),
		solutionLanguage(),
		getLocale(),
	]);
	if (budget === null) notFound();
	const solution = question === null ? undefined : solutionOf(question, language);
	const view = question === null ? null : viewOf(question);
	return (
		<JobDraft
			jobId={job.id}
			initial={toJobForm({ job, capByStage: budget.capByStage, locale: toLocale(locale) })}
			assessment={assessment}
			question={view}
			language={language}
			solution={solution}
			tab={DraftTabSchema.parse(tab)}
		/>
	);
}

/** The question the draft's technical interview asks; null for none yet. */
function asked(orgId: OrgId, job: JobDetails) {
	if (job.questionId === null) return null;
	return models.questions.get(orgId, job.questionId);
}

/** What publishing requires of a job (PUBLISH_FIELDS); a published job without it is corrupt. */
function required<T>(value: T | null): T {
	if (value === null) throw new Error("a published job lacks its assessment or question");
	return value;
}
