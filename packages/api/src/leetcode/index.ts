import { type AnyQuery, type Reads, safe, type VariablesOf } from "@xhire/common";
import { z } from "zod";

import { send } from "@/http";
import {
	LIST,
	playgroundCodes,
	QUESTION,
	questionTemplates,
	RANKING,
	solutions,
} from "@/leetcode/queries";
import {
	type Access,
	type CommunitySolution,
	ListSchema,
	type PlaygroundCode,
	PlaygroundsSchema,
	type Question,
	QuestionSchema,
	type QuestionSummary,
	RankingSchema,
	SolutionsSchema,
	type Template,
	TemplatesSchema,
} from "@/leetcode/schema";

/**
 * LeetCode's questions and their solutions, through the GraphQL API behind leetcode.com.
 * It is unofficial and needs no login, so it can change under us: every answer is parsed
 * strictly, and a change fails loudly. Premium questions are only listed: without a Premium
 * login LeetCode hides their statement, solutions and templates, and its API cannot filter
 * them itself.
 *
 *   const { questions, next } = await leetcode.list({ skip: 0, pageSize: 50, access: "free" });
 *   const twoSum = await leetcode.question("two-sum");
 *   const top = await leetcode.communitySolutions({ slug: "two-sum", limit: 3 });
 *   const codes = await leetcode.playgrounds(["WTVGRyeD"]);
 *   const starters = await leetcode.templates(["two-sum", "add-two-numbers"]);
 */

export type {
	Access,
	CommunitySolution,
	PlaygroundCode,
	Question,
	QuestionSummary,
	Template,
} from "@/leetcode/schema";

/** The one URL every query is posted to. */
const ENDPOINT = "https://leetcode.com/graphql";

/** An answer to a query that worked: its data, which the query's schema reads. */
const AnswerSchema = z.strictObject({ data: z.unknown() });

/** What every query takes besides its arguments. */
type Options = {
	/** Aborts the query, e.g. `AbortSignal.timeout(10_000)`. */
	signal?: AbortSignal;
};

/** A page of the question list. */
type QuestionPage = {
	/** The page's questions with the access asked, in LeetCode's order. */
	questions: QuestionSummary[];
	/** The `skip` of the next page; null after the last. */
	next: number | null;
};

/**
 * Sends the query and parses its data with `schema`, which must read exactly what the query
 * answers (Reads). Fails as `send` in http.ts does, or when the answer comes in a shape we do
 * not know (a GraphQL error, or a change to the API).
 */
async function request<Q extends AnyQuery, S extends z.ZodType>(
	{ query, variables, schema }: { query: Q; variables: VariablesOf<Q>; schema: S & Reads<S, Q> },
	{ signal }: Options,
): Promise<z.output<S>> {
	const { status, body } = await send({
		service: "LeetCode",
		url: ENDPOINT,
		init: {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ query: query.print(), variables }),
			signal,
		},
	});

	return safe(async () => schema.parse(AnswerSchema.parse(JSON.parse(body)).data)).unwrap(
		`LeetCode answered HTTP ${status} in a shape we do not know: ${body}`,
	);
}

/**
 * The `skip` of the page after one that read `read` questions from `skip`. It follows what
 * came back, not what was asked, as LeetCode caps a page at 100: asking 200 from 0 reads 100,
 * so the next page is 100. Null after the last page, or when a page reads none.
 */
function nextSkip({ skip, read, total }: { skip: number; read: number; total: number }) {
	if (read === 0 || skip + read >= total) return null;
	return skip + read;
}

/**
 * A page of the list: of up to `pageSize` questions from the `skip`th on, those with this
 * access. A page with #241 to #250 holds #243 Shortest Word Distance, a premium question, so
 * `access: "free"` answers nine of them and `access: "premium"` that one.
 */
export async function list(
	{ skip, pageSize, access }: { skip: number; pageSize: number; access: Access },
	options: Options = {},
): Promise<QuestionPage> {
	const { total, page } = await request(
		{ query: LIST, variables: { skip, limit: pageSize }, schema: ListSchema },
		options,
	);
	return {
		questions: page.filter((listed) => listed.access === access).map(({ question }) => question),
		next: nextSkip({ skip, read: page.length, total }),
	};
}

/** The free question with this slug, in full; null when LeetCode has none, or it is premium. */
export async function question(slug: string, options: Options = {}): Promise<Question | null> {
	return request(
		{ query: QUESTION, variables: { titleSlug: slug }, schema: QuestionSchema },
		options,
	);
}

/**
 * The `limit` most upvoted solutions users posted to the question, most upvoted first, in two
 * queries: the ranking, then the solutions. LeetCode's own is ranked among them but is the
 * official solution, so one more is ranked to take its place.
 */
export async function communitySolutions(
	{ slug, limit }: { slug: string; limit: number },
	options: Options = {},
): Promise<CommunitySolution[]> {
	const ranked = await request(
		{ query: RANKING, variables: { questionSlug: slug, first: limit + 1 }, schema: RankingSchema },
		options,
	);
	const ids = ranked.slice(0, limit);
	if (ids.length === 0) return [];
	return request({ query: solutions(ids), variables: {}, schema: SolutionsSchema }, options);
}

/**
 * The starter templates of these questions, the code each one's editor opens with, by slug, in
 * one query: each language in LeetCode's order; null for a premium question, whose LeetCode
 * hides, or a slug it does not have.
 *   ["two-sum", "meeting-rooms"] → { "two-sum": [{ language: "cpp", code }, …], "meeting-rooms": null }
 */
export async function templates(
	slugs: readonly string[],
	options: Options = {},
): Promise<Record<string, Template[] | null>> {
	if (slugs.length === 0) return {};

	/** Each slug under an alias, as GraphQL answers one field per alias: `{ q0: "two-sum" }`. */
	const aliases = Object.fromEntries(slugs.map((slug, index) => [`q${index}`, slug]));
	const answers = await request(
		{ query: questionTemplates(aliases), variables: {}, schema: TemplatesSchema },
		options,
	);

	/** The answers back under their slugs: `{ q0: [...] }` → `{ "two-sum": [...] }`. */
	return Object.fromEntries(Object.entries(aliases).map(([alias, slug]) => [slug, answers[alias]]));
}

/**
 * The code of these playgrounds, the editors LeetCode embeds in solutions, by id, in one query:
 * each language in LeetCode's order; null for a playground deleted since.
 */
export async function playgrounds(
	ids: readonly string[],
	options: Options = {},
): Promise<Record<string, PlaygroundCode[] | null>> {
	if (ids.length === 0) return {};
	const aliases = Object.fromEntries(ids.map((id, index) => [`p${index}`, id]));
	const codes = await request(
		{ query: playgroundCodes(aliases), variables: {}, schema: PlaygroundsSchema },
		options,
	);
	return Object.fromEntries(Object.entries(aliases).map(([alias, id]) => [id, codes[alias]]));
}
