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
const PARAMS = {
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
		stages: known(params[PARAMS.stages], STAGES),
		statuses: known(params[PARAMS.statuses], APPLICANT_STATUSES),
		places: idsOf(params[PARAMS.places], isLocationId),
		experience: known(params[PARAMS.experience], EXPERIENCE_RANGES),
		salary: known(params[PARAMS.salary], SALARY_RANGES),
	};
}

/** The query holding these filters, for route()'s `query`: none give {} and the bare path. */
export function toQuery(filters: ApplicantFilters): Record<string, string> {
	return queryOf({
		[PARAMS.stages]: filters.stages,
		[PARAMS.statuses]: filters.statuses,
		[PARAMS.places]: filters.places,
		[PARAMS.experience]: filters.experience,
		[PARAMS.salary]: filters.salary,
	});
}
