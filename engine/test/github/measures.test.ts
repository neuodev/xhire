import { calendar, commit, openSource } from "@test/github/fixtures";
import { describe, expect, it } from "vitest";

import {
	conventionalCommits,
	measureContributionActivity,
	openSourceLevel,
} from "@/github/measures";

/** `conventional` commits in the format, then `others` that are not. */
function commits(conventional: number, others: number) {
	return [
		...Array.from({ length: conventional }, (_, i) => commit(`feat: step ${i}`)),
		...Array.from({ length: others }, (_, i) => commit(`Step ${i}`)),
	];
}

describe("conventionalCommits", () => {
	it("reads the format's headlines, with a scope and a breaking change, and nothing else", () => {
		const read = conventionalCommits([
			commit("feat: accept refunds"),
			commit("fix(api)!: refuse a negative amount"),
			commit("build(deps): bump zod"),
			commit("Fix typo"),
			commit("feature: something"),
			commit("feat:no space"),
		]);

		// 3 of 6: half, so most.
		expect(read).toEqual({ level: "most", commits: 6, conventional: 3 });
	});

	it("leaves merges out, as Git and GitHub write them", () => {
		const read = conventionalCommits([
			...commits(5, 0),
			commit("Merge pull request #12 from sara/refunds"),
			commit("Merge branch 'main' into refunds"),
			commit("Merge tag 'v6.1' of git://git.kernel.org/pub/scm/linux"),
		]);

		expect(read).toEqual({ level: "all", commits: 5, conventional: 5 });
	});

	it("reads too few commits as too-few, and each share as its level", () => {
		expect(conventionalCommits(commits(4, 0)).level).toBe("too-few");
		expect(conventionalCommits(commits(0, 10)).level).toBe("none");
		expect(conventionalCommits(commits(4, 6)).level).toBe("some");
		expect(conventionalCommits(commits(5, 5)).level).toBe("most");
		expect(conventionalCommits(commits(9, 1)).level).toBe("all");
	});
});

/** Monday to Friday. */
const WEEKDAYS = new Set([1, 2, 3, 4, 5]);

/** The index of the week `daysAgo` falls in, counted back from the calendar's last day. */
function week(daysAgo: number): number {
	return Math.floor(daysAgo / 7);
}

describe("measureContributionActivity", () => {
	it("reads no contribution at all as none", () => {
		expect(measureContributionActivity(calendar(() => 0))).toEqual({
			year: { level: "none", activeDays: 0, contributions: 0 },
			halfYear: { level: "none", activeDays: 0, contributions: 0 },
		});
	});

	it("reads every weekday as daily", () => {
		const { year, halfYear } = measureContributionActivity(
			calendar((_, weekday) => (WEEKDAYS.has(weekday) ? 2 : 0)),
		);

		expect(year.level).toBe("daily");
		expect(halfYear.level).toBe("daily");
		expect(year.contributions).toBe(year.activeDays * 2);
	});

	it("reads one day a week as weekly: 53 active days over the last 365", () => {
		const { year, halfYear } = measureContributionActivity(
			calendar((daysAgo) => (daysAgo % 7 === 0 ? 1 : 0)),
		);

		expect(year).toEqual({ level: "weekly", activeDays: 53, contributions: 53 });
		expect(halfYear).toEqual({ level: "weekly", activeDays: 26, contributions: 26 });
	});

	it("still reads 3 weeks in every 4 as weekly: 39 of 52", () => {
		const { year } = measureContributionActivity(
			calendar((daysAgo) => (daysAgo % 7 === 0 && week(daysAgo) % 4 !== 3 ? 1 : 0)),
		);

		expect(year.level).toBe("weekly");
	});

	it("reads 2 weeks in every 4 as monthly: every month active, but only half the weeks", () => {
		const { year } = measureContributionActivity(
			calendar((daysAgo) => (daysAgo % 7 === 0 && week(daysAgo) % 4 < 2 ? 1 : 0)),
		);

		expect(year.level).toBe("monthly");
	});

	it("reads one day a month as monthly", () => {
		const { year } = measureContributionActivity(
			calendar((daysAgo) => (daysAgo % 30 === 0 ? 1 : 0)),
		);

		expect(year.level).toBe("monthly");
	});

	it("reads a few busy days as rare, however many contributions they hold", () => {
		const busy = new Set([10, 100, 200]);
		const { year } = measureContributionActivity(
			calendar((daysAgo) => (busy.has(daysAgo) ? 100 : 0)),
		);

		expect(year).toEqual({ level: "rare", activeDays: 3, contributions: 300 });
	});

	it("shows a stop over the last 6 months next to the year before it", () => {
		const { year, halfYear } = measureContributionActivity(
			calendar((daysAgo) => (daysAgo >= 182 ? 1 : 0)),
		);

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
