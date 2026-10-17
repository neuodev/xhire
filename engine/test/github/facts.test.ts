import { calendar, openSource } from "@test/github/fixtures";
import { describe, expect, it } from "vitest";

import { activities, openSourceLevel } from "@/github/facts";

/** Monday to Friday. */
const WEEKDAYS = new Set([1, 2, 3, 4, 5]);

/** The index of the week `daysAgo` falls in, counted back from the calendar's last day. */
function week(daysAgo: number): number {
	return Math.floor(daysAgo / 7);
}

describe("activities", () => {
	it("reads no contribution at all as none", () => {
		expect(activities(calendar(() => 0))).toEqual({
			year: { level: "none", activeDays: 0, contributions: 0 },
			halfYear: { level: "none", activeDays: 0, contributions: 0 },
		});
	});

	it("reads every weekday as daily", () => {
		const { year, halfYear } = activities(
			calendar((_, weekday) => (WEEKDAYS.has(weekday) ? 2 : 0)),
		);

		expect(year.level).toBe("daily");
		expect(halfYear.level).toBe("daily");
		expect(year.contributions).toBe(year.activeDays * 2);
	});

	it("reads one day a week as weekly: 53 active days over the last 365", () => {
		const { year, halfYear } = activities(calendar((daysAgo) => (daysAgo % 7 === 0 ? 1 : 0)));

		expect(year).toEqual({ level: "weekly", activeDays: 53, contributions: 53 });
		expect(halfYear).toEqual({ level: "weekly", activeDays: 26, contributions: 26 });
	});

	it("still reads 3 weeks in every 4 as weekly: 39 of 52", () => {
		const { year } = activities(
			calendar((daysAgo) => (daysAgo % 7 === 0 && week(daysAgo) % 4 !== 3 ? 1 : 0)),
		);

		expect(year.level).toBe("weekly");
	});

	it("reads 2 weeks in every 4 as monthly: every month active, but only half the weeks", () => {
		const { year } = activities(
			calendar((daysAgo) => (daysAgo % 7 === 0 && week(daysAgo) % 4 < 2 ? 1 : 0)),
		);

		expect(year.level).toBe("monthly");
	});

	it("reads one day a month as monthly", () => {
		const { year } = activities(calendar((daysAgo) => (daysAgo % 30 === 0 ? 1 : 0)));

		expect(year.level).toBe("monthly");
	});

	it("reads a few busy days as rare, however many contributions they hold", () => {
		const busy = new Set([10, 100, 200]);
		const { year } = activities(calendar((daysAgo) => (busy.has(daysAgo) ? 100 : 0)));

		expect(year).toEqual({ level: "rare", activeDays: 3, contributions: 300 });
	});

	it("shows a stop over the last 6 months next to the year before it", () => {
		const { year, halfYear } = activities(calendar((daysAgo) => (daysAgo >= 182 ? 1 : 0)));

		expect(year).toEqual({ level: "rare", activeDays: 183, contributions: 183 });
		expect(halfYear).toEqual({ level: "none", activeDays: 0, contributions: 0 });
	});
});

describe("openSourceLevel", () => {
	it("reads nothing given to others' repositories as none", () => {
		expect(openSourceLevel(openSource())).toBe("none");
	});

	it("reads issues, or pull requests none of which was merged, as unmerged", () => {
		expect(openSourceLevel(openSource({ issueCount: 3 }))).toBe("unmerged");
		expect(openSourceLevel(openSource({ pullRequestCount: 2 }))).toBe("unmerged");
	});

	it("reads 1 to 4 merged pull requests as occasional, and 5 or more as regular", () => {
		expect(openSourceLevel(openSource({ pullRequestCount: 1, mergedCount: 1 }))).toBe("occasional");
		expect(openSourceLevel(openSource({ pullRequestCount: 9, mergedCount: 4 }))).toBe("occasional");
		expect(openSourceLevel(openSource({ pullRequestCount: 9, mergedCount: 5 }))).toBe("regular");
	});
});
