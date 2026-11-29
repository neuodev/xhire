import { isLocationId, STAGES } from "@xhire/common";
import {
	APPLICANT_STATUSES,
	type ApplicantFilters,
	type ApplicantPlace,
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

/**
 * The filters a job's list is read with: the query's (parseFilters), without a place none of its
 * applicants lives in (`places`, Applications.placesForJob), which no chip names. The list and an
 * application's pager both read them so, so the pager steps through the very list it was opened
 * from.
 *   ?place=<Cairo>,<Aswan>, places [Cairo, Giza] → places [Cairo]
 *   ?place=<Aswan>, places [Cairo]               → no place: everyone, as the list shows
 */
export function parseListFilters(
	params: SearchParams,
	places: readonly ApplicantPlace[],
): ApplicantFilters {
	const asked = parseFilters(params);
	return {
		...asked,
		places: asked.places.filter((place) => places.some((each) => each.id === place)),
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
