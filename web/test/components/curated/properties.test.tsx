import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { SourceProperty, StatusProperty, UsageProperty } from "@/components/curated/properties";

describe("StatusProperty", () => {
	it("says where it stands, a dashed backlog ring while a draft, done once published", () => {
		const draft = renderInEnglish(<StatusProperty published={false} />);
		expect(draft).toContain("text-status-backlog");
		expect(draft).toContain(">Draft<");

		const published = renderInEnglish(<StatusProperty published />);
		expect(published).toContain("text-status-done");
		expect(published).toContain(">Published<");
	});
});

describe("UsageProperty", () => {
	it("names the jobs using it, leaving out a kind none is", () => {
		expect(renderInEnglish(<UsageProperty usage={{ drafts: 3, published: 0 }} />)).toContain(
			"3 drafts",
		);
		expect(renderInEnglish(<UsageProperty usage={{ drafts: 0, published: 1 }} />)).toContain(
			"1 published job",
		);
		expect(renderInEnglish(<UsageProperty usage={{ drafts: 3, published: 4 }} />)).toContain(
			"3 drafts, 4 published jobs",
		);
	});

	it("says nothing for one no job uses", () => {
		const html = renderInEnglish(<UsageProperty usage={{ drafts: 0, published: 0 }} />);

		expect(html).not.toContain("draft");
		expect(html).not.toContain("published");
	});
});

describe("SourceProperty", () => {
	it("links where it came from by its name, else by its site", () => {
		const named = renderInEnglish(
			<SourceProperty
				url="https://leetcode.com/problems/two-sum/"
				name="LeetCode #1"
				kind="question"
			/>,
		);
		expect(named).toContain('href="https://leetcode.com/problems/two-sum/"');
		expect(named).toContain(">LeetCode #1<");
		expect(named).toContain('data-track="open-question-source"');

		const site = renderInEnglish(
			<SourceProperty url="https://github.com/acme/rate-limiter" kind="assessment" />,
		);
		expect(site).toContain(">github.com<");
	});

	it("shows nothing for one we wrote", () => {
		expect(renderInEnglish(<SourceProperty url={null} kind="question" />)).toBe("");
	});
});
