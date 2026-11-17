import { sumBy } from "remeda";
import { z } from "zod";

/**
 * LeetCode's answers to the queries in queries.ts, parsed into what we read. GraphQL answers
 * exactly the fields a query asks for, so these are z.strictObject.
 */

/** Our difficulties, kebab-case like every enum, by LeetCode's name for each. */
const DIFFICULTY_BY_NAME = { Easy: "easy", Medium: "medium", Hard: "hard" } as const;

/** LeetCode's reaction for an upvote. */
const UPVOTE = "UPVOTE";

/** One escape in an older solution, its backslash left out: `n`, `t`, `'`, `\` or `u00e9`. */
const ESCAPE = /\\(u[0-9a-fA-F]{4}|.)/gu;

/** The base of a character's code in an escape: `u00e9` is é's code, 233, in base 16. */
const HEX = 16;

/** The control characters an escape names; any other escaped character stands for itself. */
const CONTROL_BY_ESCAPE: Record<string, string> = { n: "\n", t: "\t", r: "\r" };

/** How hard a question is. */
type Difficulty = (typeof DIFFICULTY_BY_NAME)[keyof typeof DIFFICULTY_BY_NAME];

/** A topic a question is tagged with. */
type Tag = {
	/** e.g. `Hash Table`. */
	name: string;
	/** Its id on LeetCode, e.g. `hash-table`. */
	slug: string;
};

/** Who may read a question: `free` everyone, `premium` LeetCode's Premium subscribers only. */
export type Access = "free" | "premium";

/** A question, as the list shows it. */
export type QuestionSummary = {
	/** The number LeetCode shows it under, e.g. `1` for Two Sum. */
	id: string;
	/** Its id in LeetCode's URLs and queries, e.g. `two-sum`. */
	slug: string;
	/** e.g. `Two Sum`. */
	title: string;
	difficulty: Difficulty;
	tags: Tag[];
};

/** A listed question with its access. */
type Listing = { access: Access; question: QuestionSummary };

/** A free question in full. */
export type Question = QuestionSummary & {
	/** HTML, its examples and constraints included. */
	statement: string;
	/** LeetCode's own write-up in Markdown; null when it has none or keeps it for Premium. */
	officialSolution: string | null;
};

/** A solution a LeetCode user posted. */
export type CommunitySolution = {
	/** e.g. `3619262`. */
	id: number;
	/** As its author wrote it. */
	title: string;
	/** Its author's username, e.g. `rahulvarma5297`. */
	author: string;
	upvotes: number;
	/** Markdown, its code included. */
	content: string;
};

/** A playground's code in one language. */
export type PlaygroundCode = {
	/** LeetCode's name for it, e.g. `cpp` or `python3`. */
	language: string;
	code: string;
};

/** A question's starter code in one language, what its editor opens with. */
export type Template = {
	/** LeetCode's name for it, e.g. `cpp` or `python3`. */
	language: string;
	code: string;
};

/**
 * What an escape stands for, its backslash left out: a control character it names, a character
 * by its code, or the character itself:
 *   `n` → a line break;  `u00e9` → é (233);  `'` → `'`
 */
function unescapeCharacter(escaped: string): string {
	if (escaped.length > 1) return String.fromCharCode(Number.parseInt(escaped.slice(1), HEX));
	const control = CONTROL_BY_ESCAPE[escaped];
	if (control === undefined) return escaped;
	return control;
}

/**
 * A posted solution's Markdown. Newer ones arrive as written. Older ones arrive as one escaped
 * line: `a\nb\tc` is `a`, a line break, `b`, a tab, `c`. One with a real line break is the
 * newer kind, so a `\n` in its code stays as written.
 */
function unescapeMarkdown(content: string): string {
	if (content.includes("\n")) return content;
	return content.replace(ESCAPE, (_, escaped: string) => unescapeCharacter(escaped));
}

/** A question as `listed` selects it. */
const ListedSchema = z.strictObject({
	questionFrontendId: z.string(),
	title: z.string(),
	titleSlug: z.string(),
	difficulty: z.enum(["Easy", "Medium", "Hard"]),
	isPaidOnly: z.boolean(),
	topicTags: z.array(z.strictObject({ name: z.string(), slug: z.string() })),
});

/**
 * A listed question in our names:
 *   { questionFrontendId: "1", titleSlug: "two-sum", difficulty: "Easy", … }
 *   → { id: "1", slug: "two-sum", difficulty: "easy", … }
 */
function summarizeQuestion(question: z.output<typeof ListedSchema>): QuestionSummary {
	return {
		id: question.questionFrontendId,
		slug: question.titleSlug,
		title: question.title,
		difficulty: DIFFICULTY_BY_NAME[question.difficulty],
		tags: question.topicTags,
	};
}

/**
 * A listed question, and who may read it: everyone, or Premium subscribers only:
 *   isPaidOnly false → free;  isPaidOnly true → premium
 */
function buildListing(question: z.output<typeof ListedSchema>): Listing {
	return {
		access: question.isPaidOnly ? "premium" : "free",
		question: summarizeQuestion(question),
	};
}

/** LIST's answer: how many questions there are, and the page, each with its access. */
export const ListSchema = z
	.strictObject({
		questionList: z.strictObject({
			totalNum: z.int(),
			data: z.array(ListedSchema.transform(buildListing)),
		}),
	})
	.transform(({ questionList }) => ({ total: questionList.totalNum, page: questionList.data }));

/** QUESTION's answer: null for an unknown slug, a premium question, or one with no statement. */
export const QuestionSchema = z
	.strictObject({
		question: ListedSchema.extend({
			content: z.string().nullable(),
			solution: z.strictObject({ content: z.string().nullable() }).nullable(),
		}).nullable(),
	})
	.transform(({ question }): Question | null => {
		if (question === null || question.isPaidOnly || question.content === null) return null;
		return {
			...summarizeQuestion(question),
			statement: question.content,
			officialSolution: readOfficialSolution(question.solution),
		};
	});

/**
 * LeetCode's own write-up of a question; null when it has none, or keeps it for Premium:
 *   { content: "## Approach 1…" } → "## Approach 1…";  { content: null } → null;  null → null
 */
function readOfficialSolution(solution: { content: string | null } | null): string | null {
	if (solution === null) return null;
	return solution.content;
}

/** RANKING's answer: the ids of the solutions users posted, LeetCode's own left out. */
export const RankingSchema = z
	.strictObject({
		ugcArticleSolutionArticles: z.strictObject({
			edges: z.array(
				z.strictObject({ node: z.strictObject({ topicId: z.int(), isLeetcode: z.boolean() }) }),
			),
		}),
	})
	.transform(({ ugcArticleSolutionArticles }) =>
		ugcArticleSolutionArticles.edges
			.filter(({ node }) => !node.isLeetcode)
			.map(({ node }) => node.topicId),
	);

/** How many users reacted to a solution one way, e.g. 12,260 with `UPVOTE`. */
const ReactionSchema = z.strictObject({ count: z.int(), reactionType: z.string() });

/** The upvotes among a solution's reactions: 12,260 upvotes and 15 thumbs down are 12,260. */
function countUpvotes(reactions: z.output<typeof ReactionSchema>[]): number {
	return sumBy(
		reactions.filter((reaction) => reaction.reactionType === UPVOTE),
		(reaction) => reaction.count,
	);
}

/** A posted solution as `buildSolutionsQuery` selects it. */
const ArticleSchema = z
	.strictObject({
		topicId: z.int(),
		title: z.string(),
		content: z.string(),
		author: z.strictObject({ userName: z.string() }),
		reactions: z.array(ReactionSchema),
	})
	.transform(
		(article): CommunitySolution => ({
			id: article.topicId,
			title: article.title,
			author: article.author.userName,
			upvotes: countUpvotes(article.reactions),
			content: unescapeMarkdown(article.content),
		}),
	);

/**
 * `buildSolutionsQuery`'s answer, in the order asked; a solution deleted since it was ranked is
 * null, and left out.
 */
export const SolutionsSchema = z
	.record(z.string(), ArticleSchema.nullable())
	.transform((articles) => Object.values(articles).filter((article) => article !== null));

/** A question as `buildTemplatesQuery` selects it; its templates are null for a premium question. */
const TemplatedSchema = z.strictObject({
	codeSnippets: z.array(z.strictObject({ langSlug: z.string(), code: z.string() })).nullable(),
});

/**
 * A question's templates in our names; null for an unknown slug, or a premium question, whose
 * LeetCode hides:
 *   { codeSnippets: [{ langSlug: "cpp", code }] } → [{ language: "cpp", code }]
 *   { codeSnippets: null } → null
 */
function readTemplates(question: z.output<typeof TemplatedSchema> | null): Template[] | null {
	if (question === null || question.codeSnippets === null) return null;
	return question.codeSnippets.map((snippet) => ({
		language: snippet.langSlug,
		code: snippet.code,
	}));
}

/** `buildTemplatesQuery`'s answer, by alias: each question's templates, or null. */
export const TemplatesSchema = z.record(
	z.string(),
	TemplatedSchema.nullable().transform(readTemplates),
);

/** `buildPlaygroundsQuery`'s answer, by alias: each playground's code per language, or null. */
export const PlaygroundsSchema = z.record(
	z.string(),
	z
		.array(
			z.strictObject({ code: z.string(), langSlug: z.string() }).transform(
				(playground): PlaygroundCode => ({
					language: playground.langSlug,
					code: playground.code,
				}),
			),
		)
		.nullable(),
);
