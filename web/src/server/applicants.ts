"use server";

import { JobIdSchema, STAGES, type Stage } from "@xhire/common";
import {
	APPLICANT_SORTS,
	byStage,
	type ListedApplicant,
	models,
	type Page,
} from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import type { ApplicantRow } from "@/components/applicants/list";
import { readPeople, searchPeople } from "@/server/people";

/**
 * The recruiter's server actions for a job's applicants list, which reads each stage a page at a
 * time. Every export of a "use server" file is a public endpoint the browser can call, so each
 * checks the recruiter again, and reads only their organization's job.
 */

/** Applicants a page holds: enough 36px lines to fill a tall screen twice. */
const PAGE_SIZE = 50;

/** The list as the recruiter narrows it: its job, its order, and the name typed ("" for none). */
const ViewSchema = z.strictObject({
	jobId: JobIdSchema,
	sort: z.enum(APPLICANT_SORTS),
	query: z.string().trim(),
});

/** See ViewSchema. */
type View = z.input<typeof ViewSchema>;

/** A page of one stage's applicants, after the cursor the one before it gave. */
const StagePageSchema = ViewSchema.extend({
	stage: z.enum(STAGES),
	after: z.string().nullable(),
});

/** The list's first reading: how many are at each stage, and each stage's first page. */
export type ApplicantsView = {
	counts: Record<Stage, number>;
	stages: Record<Stage, Page<ApplicantRow>>;
};

/** Each stage's first page of the list, and how many are at each. */
export async function viewApplicants(asked: View): Promise<ApplicantsView> {
	const view = ViewSchema.parse(asked);
	const scope = await scopeOf(view);

	/** A stage's first page. */
	const first = (stage: Stage) =>
		models.applications.pageForJob({
			...scope,
			stage,
			sort: view.sort,
			limit: PAGE_SIZE,
			after: null,
		});

	const [counts, analysis, screening, assessment, technical] = await Promise.all([
		models.applications.countByStage(scope),
		first("analysis"),
		first("screening"),
		first("assessment"),
		first("technical"),
	]);
	const pages: Record<Stage, Page<ListedApplicant>> = {
		analysis,
		screening,
		assessment,
		technical,
	};
	const people = await readPeople(
		STAGES.flatMap((stage) => pages[stage].items.map(({ userId }) => userId)),
	);
	return { counts, stages: byStage((stage) => withPeople(pages[stage], people)) };
}

/** The next page of one stage's applicants, as the recruiter scrolls to it. */
export async function pageApplicants(
	asked: z.input<typeof StagePageSchema>,
): Promise<Page<ApplicantRow>> {
	const page = StagePageSchema.parse(asked);
	const scope = await scopeOf(page);
	const applicants = await models.applications.pageForJob({
		...scope,
		stage: page.stage,
		sort: page.sort,
		limit: PAGE_SIZE,
		after: page.after,
	});
	return withPeople(applicants, await readPeople(applicants.items.map(({ userId }) => userId)));
}

/**
 * Whose applications the list reads: the recruiter's organization's, to the job, and only those
 * whose names match the search while one is typed.
 */
async function scopeOf(view: z.output<typeof ViewSchema>) {
	const { orgId } = await requireRecruiter();
	if (view.query === "") return { orgId, jobId: view.jobId };
	return { orgId, jobId: view.jobId, people: await searchPeople(view.query) };
}

/** The page's applicants, each beside who they are; null for a deleted account. */
function withPeople(
	page: Page<ListedApplicant>,
	people: Awaited<ReturnType<typeof readPeople>>,
): Page<ApplicantRow> {
	return {
		items: page.items.map((applicant) => ({
			...applicant,
			person: people.get(applicant.userId) ?? null,
		})),
		next: page.next,
	};
}
