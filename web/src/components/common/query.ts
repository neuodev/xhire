/**
 * A list's filters in its URL's query, so they survive a reload and a filtered list can be shared
 * (openings/query.ts, applicants/query.ts). Each filter is one parameter holding its values
 * separated by commas, and an empty filter is left out: ?seniority=mid,senior&place=<uuid>.
 */

/** A page's query as Next.js hands it over: a parameter given twice arrives as an array. */
export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * The allowed values a parameter names, in the allowed list's order. Lenient, since a link can be
 * typed by hand or outlive what it names: ?seniority=senior,boss,mid keeps ["mid", "senior"].
 */
export function known<T extends string>(
	param: string | string[] | undefined,
	allowed: readonly T[],
): T[] {
	const named = values(param);
	return allowed.filter((value) => named.includes(value));
}

/** The ids of a kind a parameter holds, in its order; anything that is not one is dropped. */
export function idsOf<Id extends string>(
	param: string | string[] | undefined,
	isId: (value: string) => value is Id,
): Id[] {
	return values(param).filter(isId);
}

/**
 * The query holding each parameter's values, for route()'s `query`: the empty ones left out, so
 * no filters give {} and the bare path. { seniority: ["mid", "senior"], place: [] } →
 * { seniority: "mid,senior" }.
 */
export function queryOf(params: Record<string, readonly string[]>): Record<string, string> {
	return Object.fromEntries(
		Object.entries(params)
			.filter(([, chosen]) => chosen.length > 0)
			.map(([name, chosen]) => [name, chosen.join(",")]),
	);
}

/** Whether any filter is set: when the list can come up empty because of them. */
export function isFiltered(filters: Record<string, readonly unknown[]>): boolean {
	return Object.values(filters).some((chosen) => chosen.length > 0);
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
