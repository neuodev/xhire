import { describe, expect, it } from "vitest";
import { MAX_MONTHLY_SALARY, SalarySchema } from "@/schemas/applications";

describe("SalarySchema", () => {
	it("takes a range, or one figure", () => {
		expect(SalarySchema.safeParse({ salaryMin: 20000, salaryMax: 30000 }).success).toBe(true);
		expect(SalarySchema.safeParse({ salaryMin: 25000, salaryMax: 25000 }).success).toBe(true);
		expect(SalarySchema.safeParse({ salaryMin: 1, salaryMax: MAX_MONTHLY_SALARY }).success).toBe(
			true,
		);
	});

	it("refuses a missing end", () => {
		expect(SalarySchema.safeParse({ salaryMin: 20000 }).success).toBe(false);
		expect(SalarySchema.safeParse({ salaryMax: 30000 }).success).toBe(false);
		expect(SalarySchema.safeParse({}).success).toBe(false);
		expect(SalarySchema.safeParse({ salaryMin: null, salaryMax: 30000 }).success).toBe(false);
	});

	it("refuses a maximum below the minimum, on the maximum", () => {
		const result = SalarySchema.safeParse({ salaryMin: 30000, salaryMax: 20000 });

		expect(result.error?.issues.map(({ path }) => path)).toEqual([["salaryMax"]]);
	});

	it("refuses zero, fractions, text and more than the limit", () => {
		const refused = [
			{ salaryMin: 0, salaryMax: 30000 },
			{ salaryMin: -5000, salaryMax: 30000 },
			{ salaryMin: 20000.5, salaryMax: 30000 },
			{ salaryMin: "20000", salaryMax: 30000 },
			{ salaryMin: 20000, salaryMax: MAX_MONTHLY_SALARY + 1 },
			{ salaryMin: 20000, salaryMax: 30000, currency: "USD" },
		];

		expect(refused.filter((range) => SalarySchema.safeParse(range).success)).toEqual([]);
	});
});
