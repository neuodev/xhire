import { route } from "@xhire/common";
import { CATEGORIES, CURATED_STATUSES, type CuratedFilters, DIFFICULTIES } from "@xhire/db/schemas";
import { z } from "zod";

/** A category from a select, null for any. */
export const CategorySchema = z.enum(CATEGORIES).nullable();

/** A level from a select, its difficulty; null for any. */
export const LevelSchema = z.enum(DIFFICULTIES).nullable();

/**
 * What the assessments' list reads from its address; anything else there (a typo, an old link)
 * filters nothing:
 *   ?status=draft&level=hard&query=rate → { query: "rate", status: "draft", difficulty: "hard", … }
 *   ?status=archived                    → { query: "", status: null, category: null, difficulty: null }
 */
export const FiltersSchema = z
	.object({
		query: z.string().trim().catch(""),
		status: z.enum(CURATED_STATUSES).nullable().catch(null),
		category: CategorySchema.catch(null),
		level: LevelSchema.catch(null),
	})
	.transform(({ level, ...filters }): CuratedFilters => ({ ...filters, difficulty: level }));

/**
 * The list's address with these filters, leaving out those that filter nothing.
 *   { query: "", status: "draft", category: null, difficulty: "hard" }
 *   → "/admin/assessments?status=draft&level=hard"
 */
export function listHref(filters: CuratedFilters): string {
	return route("adminAssessments", {}, { query: listParams(filters) });
}

/**
 * The filters as the address's parameters, leaving out those that filter nothing.
 *   { query: "", status: "draft", category: null, difficulty: "hard" } → { status: "draft", level: "hard" }
 */
export function listParams({
	query,
	status,
	category,
	difficulty,
}: CuratedFilters): Record<string, string> {
	const params = { query, status, category, level: difficulty };
	const set = Object.entries(params).flatMap(([key, value]) =>
		value === null || value === "" ? [] : [[key, value]],
	);
	return Object.fromEntries(set);
}
