import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { ChipLink, ListGroupSkeleton, ListPaging } from "@/components/common/list";

describe("ListGroupSkeleton", () => {
	it("draws a line per row, each of the parts asked for", () => {
		const html = renderInEnglish(
			<ListGroupSkeleton row={["status", "place", "state"]} rows={["one", "two"]} />,
		);

		expect(html.match(/<li/g)).toHaveLength(2);
		expect(html).toContain("size-3.5");
		expect(html).toContain("w-24");
	});
});

describe("ChipLink", () => {
	it("shows only its label, what it holds left to its tooltip and screen readers", () => {
		const html = renderInEnglish(
			<ChipLink href="/admin/blog" label="Drafts" hint="3 posts" active={false} track="filter" />,
		);

		expect(html).toContain('Drafts<span class="sr-only">, 3 posts</span>');
		expect(html).not.toContain('aria-current="page"');
	});

	it("holds nothing more than its label without a hint, filled while active", () => {
		const html = renderInEnglish(<ChipLink href="/admin/vault" label="Local" active track="env" />);

		expect(html).toContain(">Local</a>");
		expect(html).toContain('aria-current="page"');
		expect(html).toContain('data-track="env"');
	});
});

describe("ListPaging", () => {
	/** A page's address in these tests. */
	const href = (page: number) => `/admin?page=${page}`;

	it("says which page this is, in Western digits, between links to its neighbours", () => {
		const html = renderInEnglish(
			<ListPaging page={2} pages={1200} href={href} track="questions-page" />,
		);

		expect(html).toContain("Page 2 of 1,200");
		expect(html).toContain('href="/admin?page=1"');
		expect(html).toContain('href="/admin?page=3"');
		expect(html).toContain('data-track="questions-page"');
	});

	it("dims the way past either end", () => {
		const first = renderInEnglish(<ListPaging page={1} pages={3} href={href} track="t" />);
		const last = renderInEnglish(<ListPaging page={3} pages={3} href={href} track="t" />);

		expect(first).toContain('disabled="" aria-busy="false" aria-label="Previous"');
		expect(first).toContain('href="/admin?page=2"');
		expect(last).toContain('disabled="" aria-busy="false" aria-label="Next"');
		expect(last).not.toContain('href="/admin?page=4"');
	});

	it("shows nothing while the list fits on one page", () => {
		expect(renderInEnglish(<ListPaging page={1} pages={1} href={href} track="t" />)).toBe("");
	});
});
