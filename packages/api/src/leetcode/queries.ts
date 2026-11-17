import { gql } from "@xhire/common";

import type { LeetCodeSchema } from "@/leetcode/graphql";

/**
 * The queries we send LeetCode, built against our declaration of its schema (graphql.ts) and
 * parsed by schema.ts, whose schemas must read exactly what each query answers.
 */

const leetcode = gql.schema<LeetCodeSchema>();

/** What we read of a question wherever it is listed. */
const listed = leetcode
	.fragment("QuestionNode")
	.select("questionFrontendId", "title", "titleSlug", "difficulty", "isPaidOnly")
	.field("topicTags", (tags) => tags.select("name", "slug"));

/** A page of the question list: `limit` questions from `skip` on, and how many there are. */
export const LIST = leetcode
	.query("List")
	.variable("skip", "Int!")
	.variable("limit", "Int!")
	.field("questionList", (list) =>
		list
			.args({
				categorySlug: "",
				skip: gql.variable("skip"),
				limit: gql.variable("limit"),
				filters: {},
			})
			.select("totalNum")
			.field("data", (data) => data.include(listed)),
	);

/** A question in full, with its official solution. */
export const QUESTION = leetcode
	.query("Question")
	.variable("titleSlug", "String!")
	.field("question", (question) =>
		question
			.args({ titleSlug: gql.variable("titleSlug") })
			.include(listed)
			.select("content")
			.field("solution", (solution) => solution.select("content")),
	);

/** The ids of a question's `first` most upvoted solutions, LeetCode's own ranked among them. */
export const RANKING = leetcode
	.query("Ranking")
	.variable("questionSlug", "String!")
	.variable("first", "Int!")
	.field("ugcArticleSolutionArticles", (articles) =>
		articles
			.args({
				questionSlug: gql.variable("questionSlug"),
				orderBy: gql.enum("MOST_VOTES"),
				first: gql.variable("first"),
			})
			.field("edges", (edges) =>
				edges.field("node", (node) => node.select("topicId", "isLeetcode")),
			),
	);

/** The query for posted solutions in full, in one query: [3619262, 127810] asks `s0` and `s1`. */
export function buildSolutionsQuery(ids: readonly number[]) {
	/** Each id under an alias, as GraphQL answers one field per alias: `{ s0: "3619262" }`. */
	const idByAlias = Object.fromEntries(ids.map((id, index) => [`s${index}`, String(id)]));
	return leetcode
		.query("Solutions")
		.fields("ugcArticleSolutionArticle", idByAlias, (article, topicId) =>
			article
				.args({ topicId })
				.select("topicId", "title", "content")
				.field("author", (author) => author.select("userName"))
				.field("reactions", (reactions) => reactions.select("count", "reactionType")),
		);
}

/** The query for questions' starter templates, each under its alias: `{ q0: "two-sum" }`. */
export function buildTemplatesQuery(slugByAlias: Readonly<Record<string, string>>) {
	return leetcode
		.query("Templates")
		.fields("question", slugByAlias, (question, titleSlug) =>
			question
				.args({ titleSlug })
				.field("codeSnippets", (snippets) => snippets.select("langSlug", "code")),
		);
}

/** The query for playgrounds' code, each under its alias: `{ p0: "WTVGRyeD" }`. */
export function buildPlaygroundsQuery(idByAlias: Readonly<Record<string, string>>) {
	return leetcode
		.query("Playgrounds")
		.fields("allPlaygroundCodes", idByAlias, (codes, uuid) =>
			codes.args({ uuid }).select("code", "langSlug"),
		);
}
