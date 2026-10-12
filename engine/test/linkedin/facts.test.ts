import { m, NOW, profile, recommendation, role } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { completeness, flags, median, medianStint, monthOf, span, stints } from "@/linkedin/facts";
import { monthLabel } from "@/linkedin/profile";

const now = monthOf(NOW);

describe("months", () => {
	it("counts a span with both ends: January to December is 12", () => {
		expect(span(m("2024-01"), m("2024-12"))).toBe(12);
		expect(monthLabel(m("2024-04"))).toBe("2024-04");
		expect(monthLabel(now)).toBe("2026-10");
	});
});

describe("stints", () => {
	it("merges consecutive positions at one company: a promotion is not a job change", () => {
		const merged = stints(
			[
				role("Acme", "2020-01", "2021-12"),
				role("ACME", "2022-01", "present", { title: "Senior Backend Engineer" }),
			],
			now,
		);

		expect(merged).toEqual([{ company: "Acme", start: m("2020-01"), end: now, current: true }]);
	});

	it("keeps a return to a company after another job as a stint of its own", () => {
		const all = stints(
			[
				role("Acme", "2018-01", "2019-12"),
				role("Fawry", "2020-01", "2020-12"),
				role("Acme", "2021-01", "2023-12"),
			],
			now,
		);

		expect(all.map(({ company }) => company)).toEqual(["Acme", "Fawry", "Acme"]);
	});

	it("leaves out internships, freelance work and undated positions", () => {
		const all = stints(
			[
				role("Acme", "2018-06", "2018-09", { type: "internship" }),
				role("Upwork", "2019-01", "2019-12", { type: "freelance" }),
				role("Somewhere", "2019-01", "2019-12", { start: null }),
				role("Fawry", "2020-01", "2021-12"),
			],
			now,
		);

		expect(all.map(({ company }) => company)).toEqual(["Fawry"]);
	});

	it("never merges two unnamed companies", () => {
		const all = stints(
			[
				role("x", "2020-01", "2020-12", { company: null }),
				role("x", "2021-01", "2021-12", { company: null }),
			],
			now,
		);

		expect(all).toHaveLength(2);
	});
});

describe("median", () => {
	it.each([
		[[10, 36, 80], 36],
		[[8, 12], 10],
		[[5], 5],
		[[], null],
	])("of %j is %s", (values, expected) => {
		expect(median(values)).toBe(expected);
	});
});

describe("medianStint", () => {
	it("is the doc's example: A 36, B 10, C 80 (current) → 36", () => {
		const all = stints(
			[
				role("A", "2013-01", "2015-12"),
				role("B", "2016-01", "2016-10"),
				role("C", "2020-03", "present"),
			],
			m("2026-10"),
		);

		expect(medianStint(all)).toBe(36);
	});

	it("leaves a current stint under 12 months out: A 36, B 3 (current) → 36", () => {
		const all = stints(
			[role("A", "2020-01", "2022-12"), role("B", "2026-08", "present")],
			m("2026-10"),
		);

		expect(medianStint(all)).toBe(36);
	});

	it("skips one employer, and under 2 years of experience", () => {
		expect(medianStint(stints([role("A", "2016-01", "present")], now))).toBeNull();
		expect(
			medianStint(stints([role("A", "2020-01", "2020-12"), role("B", "2021-01", "2021-08")], now)),
		).toBeNull();
	});
});

describe("completeness", () => {
	it("counts the six checks present", () => {
		expect(completeness(profile())).toEqual({ present: 6, of: 6 });
		expect(completeness(profile({ photo: null, about: null }))).toEqual({ present: 4, of: 6 });
	});

	it("reads the description of the current role, or the latest one", () => {
		const undescribed = profile({
			positions: [
				role("Old", "2015-01", "2017-12"),
				role("Current", "2018-01", "present", { description: null }),
			],
		});
		const withUndatedRole = profile({
			positions: [
				role("Undated", "2010-01", "2011-01", { start: null, description: null }),
				role("Latest", "2020-01", "2021-01"),
			],
		});

		expect(completeness(undescribed).present).toBe(5);
		expect(completeness(withUndatedRole).present).toBe(6);
		expect(completeness(profile({ positions: [], skills: ["Go"], schools: [] })).present).toBe(3);
	});
});

describe("flags", () => {
	const quiet = {
		posts: [],
		comments: [],
		seniority: "senior" as const,
		experienceYears: null,
		now: NOW,
	};

	it("raises none on a steady, active profile", () => {
		const raised = flags({
			...quiet,
			profile: profile({ recommendations: [recommendation("Mona")] }),
		});

		expect(raised).toEqual([]);
	});

	it("flags a profile under 6 months old for a job at mid-level or above", () => {
		const fresh = profile({
			registeredAt: Date.UTC(2026, 7, 1),
			recommendations: [recommendation("Mona")],
		});

		expect(flags({ ...quiet, profile: fresh })).toEqual([
			{ flag: "new-profile", facts: { months: 2 } },
		]);
		expect(flags({ ...quiet, seniority: "junior", profile: fresh })).toEqual([]);
	});

	it("flags three or more short stints in the last 5 years", () => {
		const hopper = profile({
			recommendations: [recommendation("Mona")],
			positions: [
				role("A", "2023-01", "2023-08"),
				role("B", "2023-09", "2024-04"),
				role("C", "2024-05", "2024-12"),
				role("D", "2025-01", "present"),
			],
		});

		expect(flags({ ...quiet, profile: hopper })).toContainEqual({
			flag: "job-hopping",
			facts: { stints: 3 },
		});
	});

	it("flags a gap over 6 months that nothing covers, with its dates", () => {
		const gapped = profile({
			recommendations: [recommendation("Mona")],
			positions: [role("A", "2018-01", "2021-03"), role("B", "2022-02", "present")],
		});

		expect(flags({ ...quiet, profile: gapped })).toEqual([
			{ flag: "gap", facts: { from: "2021-04", to: "2022-01", months: 10 } },
		]);
	});

	it("does not flag a gap that study or freelance work covers", () => {
		const covered = profile({
			recommendations: [recommendation("Mona")],
			positions: [
				role("A", "2018-01", "2021-03"),
				role("Upwork", "2021-04", "2021-09", { type: "freelance" }),
				role("B", "2022-02", "present"),
			],
			schools: [{ name: "AUC", degree: "MSc", start: m("2021-09"), end: m("2022-01") }],
		});

		expect(flags({ ...quiet, profile: covered })).toEqual([]);
	});

	it("flags a silent profile: no posts, no comments, no recommendations", () => {
		expect(flags({ ...quiet, profile: profile() })).toEqual([
			{ flag: "silent-profile", facts: {} },
		]);
	});

	it("flags experience more than a year off what the candidate told us", () => {
		const active = profile({ recommendations: [recommendation("Mona")] });

		// 2019-01 to 2026-10 is 94 months. 3 years (36 months) is 58 months off; 8 years (96)
		// is 2 off, within a year.
		expect(flags({ ...quiet, experienceYears: 3, profile: active })).toEqual([
			{ flag: "experience-mismatch", facts: { linkedinMonths: 94, statedYears: 3 } },
		]);
		expect(flags({ ...quiet, experienceYears: 8, profile: active })).toEqual([]);
		expect(flags({ ...quiet, experienceYears: 3, profile: { ...active, positions: [] } })).toEqual(
			[],
		);
	});
});
