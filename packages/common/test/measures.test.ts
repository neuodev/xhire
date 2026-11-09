import { describe, expect, it } from "vitest";

import { count, egp, fraction, percent, points } from "@/measures";

describe("the units we measure with", () => {
	it("keeps each at its scale", () => {
		expect(percent(0.7).units).toBe(70);
		expect(fraction(0.8125).units).toBe(8_125);
		expect(points(87.5).units).toBe(8_750);
		expect(count(3.5).units).toBe(35_000);
		expect(egp(8).units).toBe(800);
	});
});
