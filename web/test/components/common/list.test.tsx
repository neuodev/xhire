import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { ChipLink } from "@/components/common/list";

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
