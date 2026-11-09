import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { BoardSkeleton, HiddenColumns, Lane } from "@/components/common/board";

describe("BoardSkeleton", () => {
	it("draws three lanes of cards, telling screen readers what loads", () => {
		const html = renderInEnglish(<BoardSkeleton label="Loading applicants" />);

		expect(html).toContain('<span class="sr-only">Loading applicants</span>');
		expect(html.match(/bg-group\/50/g)).toHaveLength(3);
		expect(html.match(/bg-card/g)).toHaveLength(6);
	});
});

describe("Lane", () => {
	it("heads its cards with the stage's name and how many it holds", () => {
		const html = renderInEnglish(
			<Lane stage="assessment" count={1200}>
				<p>Cards</p>
			</Lane>,
		);

		expect(html).toMatch(/Assessment<\/span>.*?>1,200</);
		expect(html.indexOf("1,200")).toBeLessThan(html.indexOf("Cards"));
	});
});

describe("HiddenColumns", () => {
	it("lists each stage with its count of none", () => {
		const html = renderInEnglish(<HiddenColumns stages={["screening", "technical"]} show />);

		expect(html).toContain("Hidden columns");
		expect(html).toMatch(/Screening interview<\/span>.*?>0</);
		expect(html).toMatch(/Technical interview<\/span>.*?>0</);
	});

	it("draws nothing with no stage to list, or while not shown", () => {
		expect(renderInEnglish(<HiddenColumns stages={[]} show />)).toBe("");
		expect(renderInEnglish(<HiddenColumns stages={["technical"]} show={false} />)).toBe("");
	});
});
