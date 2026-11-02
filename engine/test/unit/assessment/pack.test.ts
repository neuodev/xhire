import { describe, expect, it } from "vitest";

import { keepWhatFits, orderForReading } from "@/assessment/pack";

describe("orderForReading", () => {
	it("puts the README, manifests, source, tests, then the rest, the shallowest first", () => {
		const files = [
			"docs/design.md",
			"test/index.test.ts",
			"src/api/refunds.ts",
			"src/index.ts",
			"package.json",
			"README.md",
		].map((path) => ({ path, bytes: 10 }));

		expect(orderForReading(files).map(({ path }) => path)).toEqual([
			"README.md",
			"package.json",
			"src/index.ts",
			"src/api/refunds.ts",
			"test/index.test.ts",
			"docs/design.md",
		]);
	});
});

describe("keepWhatFits", () => {
	it("keeps what fits in order, skipping one too large for a smaller one after it", () => {
		const kept = keepWhatFits({ items: [6, 5, 3], cost: (item) => item, limit: 10 });

		expect(kept).toEqual([6, 3]);
	});

	it("keeps an item that takes exactly what is left", () => {
		const kept = keepWhatFits({ items: [6, 4], cost: (item) => item, limit: 10 });

		expect(kept).toEqual([6, 4]);
	});
});
