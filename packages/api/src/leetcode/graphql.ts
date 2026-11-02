import type { Arguments, Enum } from "@xhire/common";

/**
 * The part of LeetCode's GraphQL schema we query, declared by hand as LeetCode publishes none:
 * each type under the `__typename` it answers, each field as it answers it, nulls included.
 * The query builder checks every query against it. A field declared wrongly compiles, and
 * LeetCode refuses the query.
 */
export type LeetCodeSchema = {
	Query: Query;
	QuestionNode: QuestionNode;
};

type Query = {
	__typename: "Query";
	/** `filters` takes none from us, but LeetCode refuses the query without it. */
	questionList: Arguments<
		{ categorySlug: string; skip: number; limit: number; filters: Record<string, never> },
		PagifiedQuestionNode
	>;
	question: Arguments<{ titleSlug: string }, QuestionNode | null>;
	ugcArticleSolutionArticles: Arguments<
		{ questionSlug: string; orderBy: Enum<"MOST_VOTES">; first: number },
		SolutionArticleConnection
	>;
	ugcArticleSolutionArticle: Arguments<{ topicId: string }, SolutionArticleNode | null>;
	/** Null for a playground deleted since it was embedded. */
	allPlaygroundCodes: Arguments<{ uuid: string }, PlaygroundCodeNode[] | null>;
};

/** One language's code in a playground, the code editor LeetCode embeds in solutions. */
type PlaygroundCodeNode = {
	__typename: "PlaygroundCodeNode";
	code: string;
	/** e.g. `cpp` or `python3`. */
	langSlug: string;
};

type PagifiedQuestionNode = {
	__typename: "PagifiedQuestionNode";
	/** Every question, premium included. */
	totalNum: number;
	data: QuestionNode[];
};

type QuestionNode = {
	__typename: "QuestionNode";
	questionFrontendId: string;
	title: string;
	titleSlug: string;
	difficulty: "Easy" | "Medium" | "Hard";
	isPaidOnly: boolean;
	topicTags: TopicTagNode[];
	/** The statement as HTML; null for a premium question. */
	content: string | null;
	/** The official solution; null when there is none. */
	solution: ArticleNode | null;
	/** The code its editor starts with, per language; null for a premium question. */
	codeSnippets: CodeSnippetNode[] | null;
};

/** A question's starter code in one language: its signature, and the types it needs. */
type CodeSnippetNode = {
	__typename: "CodeSnippetNode";
	/** e.g. `cpp` or `python3`. */
	langSlug: string;
	code: string;
};

type TopicTagNode = { __typename: "TopicTagNode"; name: string; slug: string };

type ArticleNode = {
	__typename: "ArticleNode";
	/** Markdown; null when kept for Premium. */
	content: string | null;
};

type SolutionArticleConnection = {
	__typename: "SolutionArticleConnection";
	edges: SolutionArticleEdge[];
};

type SolutionArticleEdge = { __typename: "SolutionArticleEdge"; node: SolutionArticleNode };

type SolutionArticleNode = {
	__typename: "SolutionArticleNode";
	topicId: number;
	/** Whether LeetCode wrote it: the official solution, also ranked among the posted ones. */
	isLeetcode: boolean;
	title: string;
	content: string;
	author: UgcUserNode;
	reactions: ReactionCountNode[];
};

type UgcUserNode = { __typename: "UgcUserNode"; userName: string };

type ReactionCountNode = {
	__typename: "ReactionCountNode";
	count: number;
	/** e.g. `UPVOTE` or `THUMBS_DOWN`. */
	reactionType: string;
};
