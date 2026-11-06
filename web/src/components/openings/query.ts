import { asLocationId, asSkillId, isLocationId, isSkillId } from "@xhire/common";
import {
	EMPLOYMENT_TYPES,
	MAX_FILTER_PLACES,
	MAX_FILTER_SKILLS,
	type OpeningFilters,
	SENIORITIES,
	WORKPLACES,
} from "@xhire/db/schemas";

import { idsOf, known, queryOf, type SearchParams } from "@/components/common/query";
import type { Option } from "@/components/common/select";

/**
 * The candidate's job filters live in the URL's query (common/query.ts), so they survive opening
 * a job and coming back:
 *   /c/jobs?seniority=mid,senior&workplace=remote&place=<uuid>,<uuid>&skill=<uuid>
 */

/** The query parameter of each filter. */
const PARAMS = {
	seniorities: "seniority",
	employmentTypes: "type",
	workplaces: "workplace",
	locationIds: "place",
	skillIds: "skill",
} as const;

/**
 * The filters in a page's query, a value we do not know dropped rather than failing the page:
 * ?seniority=senior,boss,mid keeps ["mid", "senior"] (in SENIORITIES' order), ?place=nasr-city
 * keeps no place, and an 11th place is dropped (MAX_FILTER_PLACES).
 */
export function parseFilters(params: SearchParams): OpeningFilters {
	return {
		seniorities: known(params[PARAMS.seniorities], SENIORITIES),
		employmentTypes: known(params[PARAMS.employmentTypes], EMPLOYMENT_TYPES),
		workplaces: known(params[PARAMS.workplaces], WORKPLACES),
		locationIds: idsOf(params[PARAMS.locationIds], isLocationId).slice(0, MAX_FILTER_PLACES),
		skillIds: idsOf(params[PARAMS.skillIds], isSkillId).slice(0, MAX_FILTER_SKILLS),
	};
}

/** The query holding these filters, for route()'s `query`: none give {} and the bare /c/jobs. */
export function toQuery(filters: OpeningFilters): Record<string, string> {
	return queryOf({
		[PARAMS.seniorities]: filters.seniorities,
		[PARAMS.employmentTypes]: filters.employmentTypes,
		[PARAMS.workplaces]: filters.workplaces,
		[PARAMS.locationIds]: filters.locationIds,
		[PARAMS.skillIds]: filters.skillIds,
	});
}

/**
 * The filters as their fields show them: the places and skills chosen carry their names, in the
 * page's language, which the URL's ids alone do not.
 */
export type ChosenFilters = Omit<OpeningFilters, "locationIds" | "skillIds"> & {
	places: Option[];
	skills: Option[];
};

/** Nothing chosen: every open job. */
export const NOTHING_CHOSEN: ChosenFilters = {
	seniorities: [],
	employmentTypes: [],
	workplaces: [],
	places: [],
	skills: [],
};

/** The filters the chosen ones apply. */
export function toFilters(chosen: ChosenFilters): OpeningFilters {
	const { places, skills, ...rest } = chosen;
	return {
		...rest,
		locationIds: places.map((place) => asLocationId(place.value)),
		skillIds: skills.map((skill) => asSkillId(skill.value)),
	};
}
