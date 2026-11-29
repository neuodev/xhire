import { isLocationId, STAGES } from "@xhire/common";
import {
	APPLICANT_STATUSES,
	type ApplicantFilters,
	EXPERIENCE_RANGES,
	SALARY_RANGES,
} from "@xhire/db/schemas";

import { idsOf, known, queryOf, type SearchParams } from "@/components/common/query";

/**
 * A job's applicants' filters live in the URL's query (common/query.ts), so a filtered list
 * survives a reload and can be shared:
 *   /r/jobs/<id>/applicants?state=todo,done&place=<uuid>&experience=3-5
 */

/** The query parameter of each filter. */
const PARAM_BY_FILTER = {
	stages: "stage",
	statuses: "state",
	places: "place",
	experience: "experience",
	salary: "salary",
} as const satisfies Record<keyof ApplicantFilters, string>;

/**
 * The filters in a page's query, a value we do not know dropped rather than failing the page:
 * ?state=done,lost,todo keeps ["todo", "done"] (in APPLICANT_STATUSES' order), and ?place=cairo
 * keeps no place.
 */
export function parseFilters(params: SearchParams): ApplicantFilters {
	return {
		stages: known(params[PARAM_BY_FILTER.stages], STAGES),
		statuses: known(params[PARAM_BY_FILTER.statuses], APPLICANT_STATUSES),
		places: idsOf(params[PARAM_BY_FILTER.places], isLocationId),
		experience: known(params[PARAM_BY_FILTER.experience], EXPERIENCE_RANGES),
		salary: known(params[PARAM_BY_FILTER.salary], SALARY_RANGES),
	};
}

/** The query holding these filters, for route()'s `query`: none give {} and the bare path. */
export function toQuery(filters: ApplicantFilters): Record<string, string> {
	return queryOf({
		[PARAM_BY_FILTER.stages]: filters.stages,
		[PARAM_BY_FILTER.statuses]: filters.statuses,
		[PARAM_BY_FILTER.places]: filters.places,
		[PARAM_BY_FILTER.experience]: filters.experience,
		[PARAM_BY_FILTER.salary]: filters.salary,
	});
}
