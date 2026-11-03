"use server";

import { JobIdSchema } from "@xhire/common";
import { type JobPage, models, type OpeningFilters, OpeningFiltersSchema } from "@xhire/db/worker";

import { requireCandidate } from "@/auth/candidate";

/**
 * The candidate's server actions. Every export of a "use server" file is a public endpoint the
 * browser can call, so each re-checks the candidate.
 */

/**
 * A page of the jobs open to candidates that the filters keep, latest published first: the
 * first when `from` is null, else the page starting at that job (the previous page's `next`,
 * under the same filters).
 */
export async function listOpenings({
	from,
	filters,
}: {
	from: string | null;
	filters: OpeningFilters;
}): Promise<JobPage> {
	await requireCandidate();
	return models.jobs.listOpen({
		from: JobIdSchema.nullable().parse(from),
		limit: 20,
		filters: OpeningFiltersSchema.parse(filters),
	});
}
