import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Skeleton, varied } from "@/components/common/skeleton";

describe("Skeleton", () => {
	it("rounds a bar as a line of text unless it is given its own corners, as a button's pill", () => {
		const bar = renderToStaticMarkup(<Skeleton className="h-4 w-24" />);
		const pill = renderToStaticMarkup(<Skeleton className="h-7 w-24 rounded-pill" />);

		expect(bar).toContain('class="skeleton rounded-sm h-4 w-24"');
		expect(pill).toContain('class="skeleton h-7 w-24 rounded-pill"');
	});
});

describe("varied", () => {
	const rem = { min: 4, max: 8, unit: "rem" } as const;

	it("steps a run of bars through the range by the golden ratio, rounded to a tenth", () => {
		expect([0, 1, 2, 3].map((index) => varied(index, rem))).toEqual([
			"4rem",
			"6.5rem",
			"4.9rem",
			"7.4rem",
		]);
		expect(varied(1, { min: 50, max: 90, unit: "%" })).toBe("74.7%");
	});

	it("gives no two neighbours the same width, and stays in its range", () => {
		const widths = Array.from({ length: 12 }, (_, index) => Number.parseFloat(varied(index, rem)));

		expect(widths.every((width) => width >= 4 && width <= 8)).toBe(true);
		expect(widths.slice(1).every((width, index) => width !== widths.at(index))).toBe(true);
	});
});
