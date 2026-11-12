import { m, NOW, profile, recommendation, role } from "@test/linkedin";
import { describe, expect, it } from "vitest";

import { flags, monthOf, span, stints } from "@/linkedin/flags";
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

describe("flags", () => {
	const quiet = {
		posts: [{ text: "Shipped our payouts service", postedAt: NOW }],
		comments: [],
		seniority: "senior" as const,
		experienceYears: null,
		now: NOW,
	};

	it("raises none on a steady, active profile", () => {
		const raised = flags({
			...quiet,
			profile: profile({ recommendations: [recommendation("Hesham")] }),
		});

		expect(raised).toEqual([]);
	});

	it("flags a profile with no post as empty, whatever work it lists", () => {
		const active = profile({ recommendations: [recommendation("Hesham")] });

		expect(flags({ ...quiet, profile: active, posts: [] })).toEqual([
			{ flag: "empty-profile", details: {} },
		]);
	});

	it("flags a profile with no position and no school as empty, even with a post", () => {
		const bare = profile({
			recommendations: [recommendation("Hesham")],
			positions: [],
			schools: [],
		});

		expect(flags({ ...quiet, profile: bare })).toEqual([{ flag: "empty-profile", details: {} }]);
	});

	it("takes a school in place of a position", () => {
		const student = profile({
			recommendations: [recommendation("Hesham")],
			positions: [],
			schools: [{ name: "Cairo University", degree: null, start: null, end: null }],
		});

		expect(flags({ ...quiet, profile: student })).toEqual([]);
	});

	it("flags a profile under 6 months old for a job at mid-level or above", () => {
		const fresh = profile({
			registeredAt: Date.UTC(2026, 7, 1),
			recommendations: [recommendation("Hesham")],
		});

		expect(flags({ ...quiet, profile: fresh })).toEqual([
			{ flag: "new-profile", details: { months: 2 } },
		]);
		expect(flags({ ...quiet, seniority: "junior", profile: fresh })).toEqual([]);
	});

	it("flags three or more short stints in the last 5 years", () => {
		const hopper = profile({
			recommendations: [recommendation("Hesham")],
			positions: [
				role("A", "2023-01", "2023-08"),
				role("B", "2023-09", "2024-04"),
				role("C", "2024-05", "2024-12"),
				role("D", "2025-01", "present"),
			],
		});

		expect(flags({ ...quiet, profile: hopper })).toContainEqual({
			flag: "job-hopping",
			details: { stints: 3 },
		});
	});

	it("leaves short roles held alongside another job out of job hopping", () => {
		const contributor = profile({
			recommendations: [recommendation("Hesham")],
			positions: [
				role("Panther", "2021-04", "2024-05"),
				role("Synthetix", "2023-02", "2023-07"),
				role("Gosub", "2023-09", "2023-12"),
				role("B", "2024-06", "2025-01"),
				role("C", "2025-02", "present"),
			],
		});

		expect(flags({ ...quiet, profile: contributor })).toEqual([]);
	});

	it("still counts short jobs that overlap only at the handover", () => {
		const hopper = profile({
			recommendations: [recommendation("Hesham")],
			positions: [
				role("A", "2023-01", "2023-08"),
				role("B", "2023-07", "2024-02"),
				role("C", "2024-02", "2024-09"),
				role("D", "2024-10", "present"),
			],
		});

		expect(flags({ ...quiet, profile: hopper })).toContainEqual({
			flag: "job-hopping",
			details: { stints: 3 },
		});
	});

	it("flags a gap over 6 months that nothing covers, with its dates", () => {
		const gapped = profile({
			recommendations: [recommendation("Hesham")],
			positions: [role("A", "2018-01", "2021-03"), role("B", "2022-02", "present")],
		});

		expect(flags({ ...quiet, profile: gapped })).toEqual([
			{ flag: "gap", details: { from: "2021-04", to: "2022-01", months: 10 } },
		]);
	});

	it("does not flag a gap that study or freelance work covers", () => {
		const covered = profile({
			recommendations: [recommendation("Hesham")],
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
		expect(flags({ ...quiet, profile: profile(), posts: [] })).toEqual([
			{ flag: "silent-profile", details: {} },
			{ flag: "empty-profile", details: {} },
		]);
	});

	it("flags a profile with no photo; how a photo presents them is Clef's to answer", () => {
		const active = { recommendations: [recommendation("Hesham")] };

		expect(flags({ ...quiet, profile: profile({ ...active, photo: null }) })).toEqual([
			{ flag: "no-photo", details: {} },
		]);
		expect(flags({ ...quiet, profile: profile(active) })).toEqual([]);
	});

	it("flags experience more than a year off what the candidate told us", () => {
		const active = profile({ recommendations: [recommendation("Hesham")] });

		// 2019-01 to 2026-10 is 94 months. 3 years (36 months) is 58 months off; 8 years (96)
		// is 2 off, within a year.
		expect(flags({ ...quiet, experienceYears: 3, profile: active })).toEqual([
			{ flag: "experience-mismatch", details: { linkedinMonths: 94, statedYears: 3 } },
		]);
		expect(flags({ ...quiet, experienceYears: 8, profile: active })).toEqual([]);
		expect(flags({ ...quiet, experienceYears: 3, profile: { ...active, positions: [] } })).toEqual(
			[],
		);
	});
});
