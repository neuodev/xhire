import { STAGES } from "@xhire/common";
import { z } from "zod";

import {
	APPLICATION_STATUSES,
	readApplicationStatus,
	readStageStatus,
} from "@/applications/progress";
import type { Placed } from "@/components/applications/standing";
import { known, queryOf, type SearchParams } from "@/components/common/query";

/**
 * A candidate's applications' filters live in the URL's query (common/query.ts), so a filtered list
 * survives a reload and the way back from an application:
 *   /c/applications?stage=screening,technical&state=todo
 */

/** What a candidate narrows their applications by: the stages and the statuses to keep. */
export const ApplicationFiltersSchema = z.strictObject({
	stages: z.array(z.enum(STAGES)),
	statuses: z.array(z.enum(APPLICATION_STATUSES)),
});

/** See ApplicationFiltersSchema. */
export type ApplicationFilters = z.infer<typeof ApplicationFiltersSchema>;

/** Every application. */
export const NO_APPLICATION_FILTERS: ApplicationFilters = { stages: [], statuses: [] };

/** The query parameter of each filter. */
const PARAM_BY_FILTER = {
	stages: "stage",
	statuses: "state",
} as const satisfies Record<keyof ApplicationFilters, string>;

/**
 * The filters in the page's query, a value we do not know dropped rather than failing the page:
 * ?state=done,lost,todo keeps ["todo", "done"] (in APPLICATION_STATUSES' order).
 */
export function parseFilters(params: SearchParams): ApplicationFilters {
	return {
		stages: known(params[PARAM_BY_FILTER.stages], STAGES),
		statuses: known(params[PARAM_BY_FILTER.statuses], APPLICATION_STATUSES),
	};
}

/** The query holding these filters, for route()'s `query`: none give {} and the bare path. */
export function toQuery(filters: ApplicationFilters): Record<string, string> {
	return queryOf({
		[PARAM_BY_FILTER.stages]: filters.stages,
		[PARAM_BY_FILTER.statuses]: filters.statuses,
	});
}

/** Whether a filter keeps this value: one with nothing chosen keeps everything. */
function keeps<T>(chosen: readonly T[], value: T): boolean {
	return chosen.length === 0 || chosen.includes(value);
}

/**
 * The applications every filter keeps; within a filter any value chosen will do:
 *   stages [screening], statuses [todo, done] → in screening, and to do or done
 */
export function filterApplications(placed: Placed[], filters: ApplicationFilters): Placed[] {
	return placed.filter(
		(each) =>
			keeps(filters.stages, each.stage) &&
			keeps(filters.statuses, readApplicationStatus(readStageStatus(each.journey))),
	);
}
