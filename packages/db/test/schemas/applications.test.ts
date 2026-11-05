import {
	asApplicationId,
	asUserId,
	newApplicationId,
	newJobId,
	newLocationId,
} from "@xhire/common";
import { describe, expect, it } from "vitest";
import {
	type Applicant,
	MAX_MONTHLY_SALARY,
	SalarySchema,
	sortApplicants,
} from "@/schemas/applications";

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

/** An applicant who applied at `createdAt`, with the experience and salary given. */
function applicant(
	createdAt: number,
	experienceYears: number | null,
	[salaryMin, salaryMax]: [number, number],
): Applicant {
	return {
		id: newApplicationId(),
		jobId: newJobId(),
		userId: asUserId("user_2Zgalal"),
		salaryMin,
		salaryMax,
		createdAt,
		experienceYears,
		location: { id: newLocationId(), name: { ar: "Maadi", en: "Maadi" }, parent: null },
	};
}

describe("sortApplicants", () => {
	/** Applied first, with no years, asking the most. */
	const none = applicant(1, null, [30000, 40000]);
	/** Two years, asking 12,000 to 20,000. */
	const junior = applicant(2, 2, [12000, 20000]);
	/** Five years, asking 12,000 to 15,000. */
	const senior = applicant(3, 5, [12000, 15000]);
	/** Applied last, two years, asking as the senior does. */
	const latest = applicant(4, 2, [12000, 15000]);
	const all = [none, junior, senior, latest];

	it.each([
		["newest", [latest, senior, junior, none]],
		["experience", [senior, latest, junior, none]],
		["salary", [latest, senior, junior, none]],
	] as const)("sorts by %s, ties to the latest application", (sort, order) => {
		expect(sortApplicants(all, sort)).toEqual(order);
	});

	it("sets those with no years last, wherever they start", () => {
		expect(sortApplicants([none, senior], "experience")).toEqual([senior, none]);
		expect(sortApplicants([senior, none], "experience")).toEqual([senior, none]);
	});

	it("breaks a tie in time by id, as SQL does", () => {
		const first = { ...none, id: asApplicationId("00000000-0000-4000-8000-000000000001") };
		const second = { ...none, id: asApplicationId("00000000-0000-4000-8000-000000000002") };

		expect(sortApplicants([second, first], "newest")).toEqual([first, second]);
		expect(sortApplicants([first, second, first], "newest")).toEqual([first, first, second]);
	});

	it("leaves the list it was given as it was", () => {
		sortApplicants(all, "newest");

		expect(all).toEqual([none, junior, senior, latest]);
	});
});
