import { renderInEnglish } from "@test/intl";
import { newQuestionId } from "@xhire/common";
import type {
	CuratedQuestionFilters,
	CuratedQuestionPage,
	CuratedQuestionSummary,
} from "@xhire/db/schemas";
import { describe, expect, it, vi } from "vitest";

import { QuestionList } from "@/components/questions/curated/list";

// The narrowing selects load through server actions, which need Cloudflare's bindings.
vi.mock("@/components/questions/curated/filters", () => ({ QuestionNarrowing: () => null }));

/** The list unfiltered, on its first page. */
const FILTERS = { query: "", status: null, difficulty: null, topic: null, page: 1 };

/** A published LeetCode question, and an empty custom draft. */
const TWO_SUM: CuratedQuestionSummary = {
	id: newQuestionId(),
	number: "1",
	title: "Two Sum",
	difficulty: "easy",
	tags: ["Array", "Hash Table"],
	status: "published",
};
const EMPTY_DRAFT: CuratedQuestionSummary = {
	id: newQuestionId(),
	number: null,
	title: "",
	difficulty: null,
	tags: [],
	status: "draft",
};

/** A page of the list holding these questions, out of 3,786. */
function pageOf(questions: CuratedQuestionSummary[], pages = 76): CuratedQuestionPage {
	return { questions, total: 3786, page: 1, pages, counts: { draft: 1, published: 3785 } };
}

describe("QuestionList", () => {
	it("counts the matches and each status, the counts only on hover", () => {
		const html = renderInEnglish(
			<QuestionList list={pageOf([TWO_SUM])} filters={FILTERS} topics={["Array"]} />,
		);

		expect(html).toContain(">3,786 questions<");
		expect(html).toContain('All<span class="sr-only">, 3,786 questions</span>');
		expect(html).toContain('Drafts<span class="sr-only">, 1 question</span>');
		expect(html).toContain('href="/admin/questions?status=published"');
		expect(html).toContain('data-track="filter-questions"');
	});

	it("shows a question's number, title, topics and difficulty, opening its editor", () => {
		const html = renderInEnglish(
			<QuestionList list={pageOf([TWO_SUM])} filters={FILTERS} topics={[]} />,
		);

		expect(html).toContain('data-track="open-question"');
		expect(html).toContain(`href="/admin/questions/${TWO_SUM.id}"`);
		expect(html).toContain('tabular-nums">1</span>');
		expect(html).toContain(">Two Sum</span>");
		expect(html).toContain(">Array, Hash Table</span>");
		expect(html).toContain('aria-label="Easy"');
	});

	it("leaves an empty draft's number and difficulty out, its title Untitled", () => {
		const html = renderInEnglish(
			<QuestionList list={pageOf([EMPTY_DRAFT])} filters={FILTERS} topics={[]} />,
		);

		expect(html).toContain('tabular-nums"></span>');
		expect(html).toContain('text-mute">Untitled</span>');
		// The difficulty's icon is a span; the row's status icon, an svg, stays.
		expect(html).not.toContain('<span role="img"');
		expect(html).toContain('<svg viewBox="0 0 14 14" role="img" aria-label="Draft"');
	});

	it("pages through the list, keeping its filters", () => {
		const filters: CuratedQuestionFilters = { ...FILTERS, status: "draft" };
		const html = renderInEnglish(
			<QuestionList list={pageOf([TWO_SUM])} filters={filters} topics={[]} />,
		);

		expect(html).toContain("Page 1 of 76");
		expect(html).toContain('href="/admin/questions?status=draft&amp;page=2"');
		expect(html).toContain('data-track="questions-page"');
	});

	it("says when the filters hold none, on a single page", () => {
		const html = renderInEnglish(
			<QuestionList list={pageOf([], 1)} filters={FILTERS} topics={[]} />,
		);

		expect(html).toContain("No questions here.");
		expect(html).not.toContain("Page 1");
	});
});
