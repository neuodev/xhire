import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import {
	listCommunitySolutions,
	listQuestions,
	readPlaygrounds,
	readQuestion,
	readTemplates,
} from "@/leetcode";
import {
	buildPlaygroundsQuery,
	buildSolutionsQuery,
	buildTemplatesQuery,
	LIST,
	RANKING,
} from "@/leetcode/queries";

/** How long a test against the live API may take: a few queries of about a second each. */
const LIVE_TIMEOUT_MS = 30_000;

/** How many times a live test is tried again, so a network hiccup does not fail the run. */
const LIVE_RETRIES = 2;

/** A page small enough to read fast. */
const PAGE_SIZE = 10;

/** The skip of the page holding questions 241 to 250, among them #243, which is premium. */
const PAGE_WITH_PREMIUM = 240;

/** The most questions LeetCode answers a page with, whatever is asked. */
const MAX_PAGE_SIZE = 100;

/** How many questions LeetCode had when these tests were written. */
const TOTAL = 4086;

/** How many posted solutions the tests ask for. */
const LIMIT = 2;

/** The sample solution's upvotes. */
const UPVOTES = 12_260;

/** The playground in Two Sum's official solution, with its code in eight languages. */
const TWO_SUM_PLAYGROUND = "WTVGRyeD";

/** Two Sum as LeetCode lists it, with `changes`. */
function buildListedQuestion(changes: Record<string, unknown> = {}) {
	return {
		questionFrontendId: "1",
		title: "Two Sum",
		titleSlug: "two-sum",
		difficulty: "Easy",
		isPaidOnly: false,
		topicTags: [{ name: "Array", slug: "array" }],
		...changes,
	};
}

/** A posted solution as LeetCode answers it, with `changes`. */
function buildArticle(changes: Record<string, unknown> = {}) {
	return {
		topicId: 3619262,
		title: "Hash map",
		content: "# Approach\nOne pass.",
		author: { userName: "rahulvarma5297" },
		reactions: [
			{ count: UPVOTES, reactionType: "UPVOTE" },
			{ count: 15, reactionType: "THUMBS_DOWN" },
		],
		...changes,
	};
}

/** A ranking of these solutions, by id, LeetCode's own among them. */
function buildRanking(...nodes: { topicId: number; isLeetcode: boolean }[]) {
	return { ugcArticleSolutionArticles: { edges: nodes.map((node) => ({ node })) } };
}

/** Answers each request in turn with the next data, and returns the mock to inspect them. */
function answerFetch(...data: unknown[]) {
	const fetchMock = vi.spyOn(globalThis, "fetch");
	data.forEach((body) => {
		fetchMock.mockResolvedValueOnce(Response.json({ data: body }));
	});
	return fetchMock;
}

/** What the request at `index` posted: its query and its variables. */
function readPosted(fetchMock: ReturnType<typeof answerFetch>, index: number) {
	const [, init] = fetchMock.mock.calls.at(index) ?? [];
	return JSON.parse(String(init?.body));
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("against the live API", { timeout: LIVE_TIMEOUT_MS, retry: LIVE_RETRIES }, () => {
	it("lists a page of questions, and where the next starts", async () => {
		const page = await listQuestions({ skip: 0, pageSize: PAGE_SIZE, access: "free" });

		expect(page.questions).toHaveLength(PAGE_SIZE);
		expect(page.questions.at(0)).toMatchObject({ id: "1", slug: "two-sum", difficulty: "easy" });
		expect(page.next).toBe(PAGE_SIZE);
	});

	it("splits a page into its free and its premium questions", async () => {
		const page = { skip: PAGE_WITH_PREMIUM, pageSize: PAGE_SIZE };
		const free = await listQuestions({ ...page, access: "free" });
		const premium = await listQuestions({ ...page, access: "premium" });

		expect(free.questions.length + premium.questions.length).toBe(PAGE_SIZE);
		expect(free.questions.map((question) => question.slug)).not.toContain("shortest-word-distance");
		expect(premium.questions.map((question) => question.slug)).toContain("shortest-word-distance");
	});

	it("reads a free question in full, with its official solution", async () => {
		const twoSum = await readQuestion("two-sum");

		expect(twoSum?.statement).toContain("Example 1:");
		expect(twoSum?.officialSolution).toContain("Approach 1");
	});

	it.each(["shortest-word-distance", "no-such-question"])("reads no %s", async (slug) => {
		expect(await readQuestion(slug)).toBeNull();
	});

	it("reads the most upvoted posted solutions, LeetCode's own left out", async () => {
		const top = await listCommunitySolutions({ slug: "two-sum", limit: LIMIT });

		expect(top).toHaveLength(LIMIT);
		expect(top).not.toContainEqual(expect.objectContaining({ author: "LeetCode" }));
		expect(top.filter((solution) => solution.upvotes > 0)).toHaveLength(LIMIT);
		expect(top.filter((solution) => solution.content.includes("\n"))).toHaveLength(LIMIT);
	});

	it("reads a playground's code in each language", async () => {
		const codesById = await readPlaygrounds([TWO_SUM_PLAYGROUND]);

		expect(codesById[TWO_SUM_PLAYGROUND]).toContainEqual({
			language: "cpp",
			code: expect.stringContaining("twoSum"),
		});
	});

	it("reads a free question's templates, and none for a premium one", async () => {
		const templatesBySlug = await readTemplates(["two-sum", "meeting-rooms"]);

		expect(templatesBySlug["two-sum"]).toContainEqual({
			language: "python3",
			code: expect.stringContaining("def twoSum"),
		});
		expect(templatesBySlug["meeting-rooms"]).toBeNull();
	});
});

describe("listQuestions", () => {
	it("posts the page asked, and keeps its free questions when asked for them", async () => {
		const data = [buildListedQuestion(), buildListedQuestion({ isPaidOnly: true })];
		const fetchMock = answerFetch({ questionList: { totalNum: TOTAL, data } });
		const { signal } = new AbortController();

		const page = await listQuestions(
			{ skip: 0, pageSize: data.length, access: "free" },
			{ signal },
		);

		expect(fetchMock).toHaveBeenCalledWith(
			"https://leetcode.com/graphql",
			expect.objectContaining({ signal }),
		);
		expect(readPosted(fetchMock, 0)).toEqual({
			query: LIST.print(),
			variables: { skip: 0, limit: data.length },
		});
		expect(page.questions).toEqual([
			{
				id: "1",
				slug: "two-sum",
				title: "Two Sum",
				difficulty: "easy",
				tags: [{ name: "Array", slug: "array" }],
			},
		]);
	});

	it("keeps a page's premium questions when asked for them", async () => {
		const data = [
			buildListedQuestion(),
			buildListedQuestion({ titleSlug: "meeting-rooms", isPaidOnly: true }),
		];
		answerFetch({ questionList: { totalNum: TOTAL, data } });

		const page = await listQuestions({ skip: 0, pageSize: data.length, access: "premium" });

		expect(page.questions.map((question) => question.slug)).toEqual(["meeting-rooms"]);
	});

	it.each([
		{ case: "a capped page", skip: 0, read: MAX_PAGE_SIZE, next: MAX_PAGE_SIZE },
		{ case: "the last page", skip: TOTAL - PAGE_SIZE, read: PAGE_SIZE, next: null },
		{ case: "an empty page", skip: 0, read: 0, next: null },
	])("starts the next page after what $case read", async ({ skip, read, next }) => {
		answerFetch({
			questionList: {
				totalNum: TOTAL,
				data: Array.from({ length: read }, () => buildListedQuestion()),
			},
		});

		expect(
			await listQuestions({ skip, pageSize: 2 * MAX_PAGE_SIZE, access: "free" }),
		).toMatchObject({ next });
	});
});

describe("readQuestion", () => {
	it.each([
		{ case: "an unknown slug", found: null },
		{
			case: "a premium question",
			found: { ...buildListedQuestion({ isPaidOnly: true }), content: null, solution: null },
		},
		{
			case: "a question with no statement",
			found: { ...buildListedQuestion(), content: null, solution: null },
		},
	])("reads nothing for $case", async ({ found }) => {
		answerFetch({ question: found });

		expect(await readQuestion("two-sum")).toBeNull();
	});

	it.each([
		{ case: "none", solution: null, officialSolution: null },
		{ case: "one kept for Premium", solution: { content: null }, officialSolution: null },
		{ case: "a free one", solution: { content: "## Approach" }, officialSolution: "## Approach" },
	])(
		"reads a question with $case as its official solution",
		async ({ solution, officialSolution }) => {
			answerFetch({ question: { ...buildListedQuestion(), content: "<p>Two Sum</p>", solution } });

			expect(await readQuestion("two-sum")).toMatchObject({
				statement: "<p>Two Sum</p>",
				officialSolution,
			});
		},
	);
});

describe("listCommunitySolutions", () => {
	it("ranks one more than asked, leaves LeetCode's own out, and reads the rest at once", async () => {
		const fetchMock = answerFetch(
			buildRanking(
				{ topicId: 1, isLeetcode: true },
				{ topicId: 2, isLeetcode: false },
				{ topicId: 3, isLeetcode: false },
			),
			{ s0: buildArticle({ topicId: 2 }), s1: buildArticle({ topicId: 3 }) },
		);

		const solutions = await listCommunitySolutions({ slug: "two-sum", limit: LIMIT });

		expect(readPosted(fetchMock, 0)).toEqual({
			query: RANKING.print(),
			variables: { questionSlug: "two-sum", first: LIMIT + 1 },
		});
		expect(readPosted(fetchMock, 1)).toEqual({
			query: buildSolutionsQuery([2, 3]).print(),
			variables: {},
		});
		expect(solutions.map((solution) => ({ id: solution.id, upvotes: solution.upvotes }))).toEqual([
			{ id: 2, upvotes: UPVOTES },
			{ id: 3, upvotes: UPVOTES },
		]);
	});

	it("decodes an older solution's escapes, and keeps a newer one as written", async () => {
		const newer = 'cout << "\\n";\nreturn 0;';
		answerFetch(
			buildRanking({ topicId: 2, isLeetcode: false }, { topicId: 3, isLeetcode: false }),
			{
				s0: buildArticle({ content: "a\\nb\\tc \\u00e9 it\\'s \\\\n" }),
				s1: buildArticle({ content: newer }),
			},
		);

		const [older, kept] = await listCommunitySolutions({ slug: "two-sum", limit: LIMIT });

		expect(older?.content).toBe("a\nb\tc é it's \\n");
		expect(kept?.content).toBe(newer);
	});

	it("leaves out a solution deleted since it was ranked", async () => {
		answerFetch(
			buildRanking({ topicId: 2, isLeetcode: false }, { topicId: 3, isLeetcode: false }),
			{ s0: null, s1: buildArticle({ topicId: 3 }) },
		);

		expect(await listCommunitySolutions({ slug: "two-sum", limit: LIMIT })).toMatchObject([
			{ id: 3 },
		]);
	});

	it("asks nothing more when no one posted a solution", async () => {
		const fetchMock = answerFetch(buildRanking({ topicId: 1, isLeetcode: true }));

		expect(await listCommunitySolutions({ slug: "two-sum", limit: LIMIT })).toEqual([]);
		expect(fetchMock).toHaveBeenCalledOnce();
	});
});

describe("readPlaygrounds", () => {
	it("reads every playground in one query, by id, null for a deleted one", async () => {
		const fetchMock = answerFetch({ p0: [{ code: "int main() {}", langSlug: "cpp" }], p1: null });

		const codesById = await readPlaygrounds([TWO_SUM_PLAYGROUND, "deleted"]);

		expect(readPosted(fetchMock, 0)).toEqual({
			query: buildPlaygroundsQuery({ p0: TWO_SUM_PLAYGROUND, p1: "deleted" }).print(),
			variables: {},
		});
		expect(codesById).toEqual({
			[TWO_SUM_PLAYGROUND]: [{ language: "cpp", code: "int main() {}" }],
			deleted: null,
		});
	});

	it("asks nothing for no playgrounds", async () => {
		const fetchMock = answerFetch();

		expect(await readPlaygrounds([])).toEqual({});
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("readTemplates", () => {
	it("reads every question's templates in one query, by slug", async () => {
		const fetchMock = answerFetch({
			q0: { codeSnippets: [{ langSlug: "cpp", code: "class Solution {};" }] },
			q1: { codeSnippets: [{ langSlug: "golang", code: "func twoSum() {}" }] },
		});

		const templatesBySlug = await readTemplates(["two-sum", "add-two-numbers"]);

		expect(readPosted(fetchMock, 0)).toEqual({
			query: buildTemplatesQuery({ q0: "two-sum", q1: "add-two-numbers" }).print(),
			variables: {},
		});
		expect(templatesBySlug).toEqual({
			"two-sum": [{ language: "cpp", code: "class Solution {};" }],
			"add-two-numbers": [{ language: "golang", code: "func twoSum() {}" }],
		});
	});

	it("reads none for a premium question, or a slug LeetCode does not have", async () => {
		answerFetch({ q0: { codeSnippets: null }, q1: null });

		expect(await readTemplates(["meeting-rooms", "unknown"])).toEqual({
			"meeting-rooms": null,
			unknown: null,
		});
	});

	it("asks nothing for no questions", async () => {
		const fetchMock = answerFetch();

		expect(await readTemplates([])).toEqual({});
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("queryLeetcode", () => {
	it("throws LeetCode's status and body when it answers with an error", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response("Too many requests", { status: 429 }),
		);

		await expect(readQuestion("two-sum")).rejects.toMatchObject({
			name: "HttpError",
			service: "LeetCode",
			status: 429,
			detail: "Too many requests",
		});
	});

	it("throws the network failure as its cause when LeetCode does not answer", async () => {
		const unreachable = new TypeError("fetch failed");
		vi.spyOn(globalThis, "fetch").mockRejectedValue(unreachable);

		await expect(readQuestion("two-sum")).rejects.toMatchObject({
			message: "LeetCode did not answer",
			cause: unreachable,
		});
	});

	it("throws the read failure as its cause when LeetCode's answer breaks off", async () => {
		const reset = new Error("connection reset");
		const broken = new ReadableStream({ start: (controller) => controller.error(reset) });
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(broken, { status: 200 }));

		await expect(readQuestion("two-sum")).rejects.toMatchObject({
			message: "LeetCode's HTTP 200 answer broke off mid-read",
			cause: reset,
		});
	});

	it("throws the body, the parse failure as its cause, for an answer in an unknown shape", async () => {
		const body = JSON.stringify({ errors: [{ message: "Cannot query field 'content'" }] });
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status: 200 }));

		const error = await readQuestion("two-sum").catch((e) => e);

		expect(error.message).toBe(`LeetCode answered HTTP 200 in a shape we do not know: ${body}`);
		expect(error.cause).toBeInstanceOf(ZodError);
	});
});
