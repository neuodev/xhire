"use server";

import { JobIdSchema } from "@xhire/common";
import { type JobPage, models, type OpeningFilters, OpeningFiltersSchema } from "@xhire/db/worker";

import { readCandidate } from "@/auth/candidate";

/**
 * The server actions of the jobs open to anyone, a signed-out visitor too. Every export of a "use
 * server" file is a public endpoint the browser can call, so each re-checks whoever is signed in.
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
	await readCandidate();
	return models.jobs.listOpen({
		from: JobIdSchema.nullable().parse(from),
		limit: 20,
		filters: OpeningFiltersSchema.parse(filters),
	});
}
