import { asLocationId, asSkillId, isLocationId, isSkillId } from "@xhire/common";
import {
	EMPLOYMENT_TYPES,
	MAX_FILTER_PLACES,
	MAX_FILTER_SKILLS,
	type OpeningFilters,
	SENIORITIES,
	WORKPLACES,
} from "@xhire/db/schemas";

import type { Option } from "@/components/common/select";

/**
 * The candidate's job filters live in the URL's query, so they survive opening a job and coming
 * back, and a filtered list can be shared. Each filter is one parameter holding its values
 * separated by commas, and an empty filter is left out:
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

/** A page's query as Next.js hands it over: a parameter given twice arrives as an array. */
export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * The filters in a page's query. Lenient, since a link can be typed by hand or outlive what it
 * names: a value we do not know is dropped rather than failing the page. So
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

/**
 * The query holding these filters, for route()'s `query`: the empty ones left out, so no
 * filters give {} and the bare /c/jobs.
 */
export function toQuery(filters: OpeningFilters): Record<string, string> {
	const entries: [string, readonly string[]][] = [
		[PARAMS.seniorities, filters.seniorities],
		[PARAMS.employmentTypes, filters.employmentTypes],
		[PARAMS.workplaces, filters.workplaces],
		[PARAMS.locationIds, filters.locationIds],
		[PARAMS.skillIds, filters.skillIds],
	];
	return Object.fromEntries(
		entries
			.filter(([, values]) => values.length > 0)
			.map(([name, values]) => [name, values.join(",")]),
	);
}

/**
 * Whether any filter is set: when the list can come up empty because of them, and they can be
 * cleared.
 */
export function isFiltered(filters: OpeningFilters): boolean {
	return Object.values(filters).some((values) => values.length > 0);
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

/**
 * A parameter's values: split at commas, trimmed, without blanks or repeats. Given twice, both
 * count: ?seniority=mid,,senior&seniority=mid gives ["mid", "senior"].
 */
function values(param: string | string[] | undefined): string[] {
	const raw = given(param).flatMap((value) => value.split(","));
	return [...new Set(raw.map((value) => value.trim()).filter((value) => value !== ""))];
}

/** Each time a parameter is given: none when it is absent. */
function given(param: string | string[] | undefined): string[] {
	if (param === undefined) return [];
	if (typeof param === "string") return [param];
	return param;
}

/** The allowed values a parameter names, in the allowed list's order. */
function known<T extends string>(param: string | string[] | undefined, allowed: readonly T[]): T[] {
	const named = values(param);
	return allowed.filter((value) => named.includes(value));
}

/** The ids of a kind a parameter holds, in its order; anything that is not one is dropped. */
function idsOf<Id extends string>(
	param: string | string[] | undefined,
	isId: (value: string) => value is Id,
): Id[] {
	return values(param).filter(isId);
}
