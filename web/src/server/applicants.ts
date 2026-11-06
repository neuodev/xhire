"use server";

import { JobIdSchema, STAGES, type Stage } from "@xhire/common";
import {
	ApplicantFiltersSchema,
	byStage,
	type ListedApplicant,
	models,
	type Page,
} from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { DisplaySchema } from "@/components/applicants/display";
import type { ApplicantRow } from "@/components/applicants/list";
import { readPeople, searchPeople } from "@/server/people";

/**
 * The recruiter's server actions for a job's applicants list, which reads each stage, or them all
 * ungrouped, a page at a time. Every export of a "use server" file is a public endpoint the
 * browser can call, so each checks the recruiter again, and reads only their organization's job.
 */

/** Applicants a page holds: enough 36px lines to fill a tall screen twice. */
const PAGE_SIZE = 50;

/** The list's scope: its job, its order, its filters, and the name typed ("" for none). */
const ScopeSchema = z.strictObject({
	jobId: JobIdSchema,
	sort: DisplaySchema.shape.sort,
	filters: ApplicantFiltersSchema,
	query: z.string().trim(),
});

/** The list as the recruiter reads it: its scope, grouped by stage or not. */
const ViewSchema = ScopeSchema.extend({ grouping: DisplaySchema.shape.grouping });

/** A page of one stage's applicants (every stage's for null), after the cursor the one before gave. */
const PageSchema = ScopeSchema.extend({
	stage: z.enum(STAGES).nullable(),
	after: z.string().nullable(),
});

/**
 * The list's first reading: how many are at each stage, and by stage each one's first page, or
 * ungrouped the first page of them all.
 */
export type ApplicantsView = { counts: Record<Stage, number> } & (
	| { grouping: "stage"; stages: Record<Stage, Page<ApplicantRow>> }
	| { grouping: "none"; all: Page<ApplicantRow> }
);

/** The list's first page, each stage's when grouped by stage, and how many are at each. */
export async function viewApplicants(asked: z.input<typeof ViewSchema>): Promise<ApplicantsView> {
	const view = ViewSchema.parse(asked);
	const scope = await scopeOf(view);

	/** The first page at `stage`, or of every stage for null. */
	const first = (stage: Stage | null) =>
		models.applications.pageForJob({
			...scope,
			stage,
			sort: view.sort,
			limit: PAGE_SIZE,
			after: null,
		});

	if (view.grouping === "none") {
		const [counts, all] = await Promise.all([models.applications.countByStage(scope), first(null)]);
		return { counts, grouping: "none", all: withPeople(all, await peopleOn([all])) };
	}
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
	const people = await peopleOn(STAGES.map((stage) => pages[stage]));
	return {
		counts,
		grouping: "stage",
		stages: byStage((stage) => withPeople(pages[stage], people)),
	};
}

/** The next page of one stage's applicants, or of them all, as the recruiter scrolls to it. */
export async function pageApplicants(
	asked: z.input<typeof PageSchema>,
): Promise<Page<ApplicantRow>> {
	const page = PageSchema.parse(asked);
	const scope = await scopeOf(page);
	const applicants = await models.applications.pageForJob({
		...scope,
		stage: page.stage,
		sort: page.sort,
		limit: PAGE_SIZE,
		after: page.after,
	});
	return withPeople(applicants, await peopleOn([applicants]));
}

/**
 * Whose applications the list reads: the recruiter's organization's, to the job, those the
 * filters keep, and only those whose names match the search while one is typed.
 */
async function scopeOf(view: z.output<typeof ScopeSchema>) {
	const { orgId } = await requireRecruiter();
	const scope = { orgId, jobId: view.jobId, filters: view.filters };
	if (view.query === "") return scope;
	return { ...scope, people: await searchPeople(view.query) };
}

/** Who applied on the pages, read at once. */
function peopleOn(pages: readonly Page<ListedApplicant>[]) {
	return readPeople(pages.flatMap((page) => page.items.map(({ userId }) => userId)));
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
