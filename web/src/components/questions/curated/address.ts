import { route } from "@xhire/common";
import {
	type CuratedQuestionFilters,
	QUESTION_DIFFICULTIES,
	QUESTION_STATUSES,
} from "@xhire/db/schemas";
import { z } from "zod";

/**
 * What our questions' list reads from its address, its page from 1; anything else there (a typo,
 * an old link) filters nothing:
 *   ?status=draft&difficulty=hard&topic=Array&page=2
 *     → { query: "", status: "draft", difficulty: "hard", topic: "Array", page: 2 }
 *   ?status=archived&difficulty=&page=0
 *     → { query: "", status: null, difficulty: null, topic: null, page: 1 }
 */
export const FiltersSchema = z.object({
	query: z.string().trim().catch(""),
	status: z.enum(QUESTION_STATUSES).nullable().catch(null),
	difficulty: z.enum(QUESTION_DIFFICULTIES).nullable().catch(null),
	topic: z.string().trim().min(1).nullable().catch(null),
	page: z.coerce.number().int().positive().catch(1),
});

/**
 * The list's address with these filters, leaving out those that filter nothing.
 *   { query: "", status: "draft", difficulty: null, topic: "Array", page: 1 }
 *   → "/admin/questions?status=draft&topic=Array"
 */
export function listHref(filters: CuratedQuestionFilters): string {
	return route("adminQuestions", {}, { query: listParams(filters) });
}

/**
 * The filters as the address's parameters, leaving out those that filter nothing, the first page
 * among them.
 *   { query: "two", status: null, difficulty: "easy", topic: null, page: 2 }
 *   → { query: "two", difficulty: "easy", page: "2" }
 */
export function listParams({
	query,
	status,
	difficulty,
	topic,
	page,
}: CuratedQuestionFilters): Record<string, string> {
	const params = { query, status, difficulty, topic, page: page === 1 ? null : String(page) };
	const set = Object.entries(params).flatMap(([key, value]) =>
		value === null || value === "" ? [] : [[key, value]],
	);
	return Object.fromEntries(set);
}
