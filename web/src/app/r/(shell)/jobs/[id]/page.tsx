import { JobIdSchema, type OrgId } from "@xhire/common";
import { type JobDetails, models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { JobDraft } from "@/components/jobs/draft";
import { Overview } from "@/components/jobs/overview";
import { DRAFT_TABS, toJobForm } from "@/components/jobs/schema";
import { solutionOf } from "@/components/questions/languages";
import { toLocale } from "@/i18n/config";
import { getAssessment } from "@/server/assessments";
import { solutionLanguage, viewOf } from "@/server/questions/view";

/** ?tab= as one of a draft's tabs; anything else opens the first. */
const DraftTabSchema = z.enum(DRAFT_TABS).catch("job");

/** ?tab= as one of a published job's tabs; anything else, or a tab the job lacks, opens the first. */
const PublishedTabSchema = z.enum(["overview", "assessment", "question"]).catch("overview");

/**
 * A job: a draft opens in the form with our agent beside it, its assessment and its technical
 * question on tabs of their own; a published one, read-only.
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

	const [job, applicants] = await Promise.all([
		models.jobs.readOrgJobDetails(orgId, id.data),
		models.applications.countForJob(orgId, id.data),
	]);
	if (job === null) notFound();
	const [question, language] = await Promise.all([asked(orgId, job), solutionLanguage()]);
	const solution = question === null ? undefined : solutionOf(question, language);
	const view = question === null ? null : viewOf(question);

	if (job.status !== "draft") {
		const assessment =
			job.assessmentId === null
				? null
				: await models.assessments.readOrgAssessment(orgId, job.assessmentId);
		return (
			<Overview
				job={job}
				applicants={applicants}
				assessment={assessment}
				question={view}
				language={language}
				solution={solution}
				tab={publishedTab(tab, { assessment: assessment !== null, question: view !== null })}
			/>
		);
	}

	const [budget, assessment] = await Promise.all([
		models.budgets.readOrgJobBudget(orgId, job.id),
		job.assessmentId === null ? null : getAssessment(job.assessmentId),
	]);
	if (budget === null) notFound();
	const locale = toLocale(await getLocale());
	return (
		<JobDraft
			jobId={job.id}
			initial={toJobForm({ job, capByStage: budget.capByStage, locale })}
			assessment={assessment}
			question={view}
			language={language}
			solution={solution}
			tab={DraftTabSchema.parse(tab)}
		/>
	);
}

/** The published job's tab asked for (?tab=), when the job has it; its overview otherwise. */
function publishedTab(asked: string | undefined, has: { assessment: boolean; question: boolean }) {
	const tab = PublishedTabSchema.parse(asked);
	if (tab === "overview" || has[tab]) return tab;
	return "overview";
}

/** The question the job's technical interview asks; null for none yet. */
function asked(orgId: OrgId, job: JobDetails) {
	if (job.questionId === null) return null;
	return models.questions.get(orgId, job.questionId);
}
