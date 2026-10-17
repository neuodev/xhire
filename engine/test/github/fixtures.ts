import type { ContributionDay, OpenSource } from "@/github/profile";

/**
 * Builders for the GitHub tests: a contribution calendar drawn day by day, and what a
 * candidate gave to others' repositories, overridable.
 */

/** The calendar's last day: 15 October 2026, UTC. */
const LAST_DAY = Date.UTC(2026, 9, 15);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** As long as GitHub's calendar: 53 weeks, from the Sunday a year back to today. */
const CALENDAR_DAYS = 371;

/**
 * A calendar whose day `daysAgo` back from the last one (0 is the last day) holds
 * `count(daysAgo, weekday)` contributions; the weekday is 0 for Sunday. Oldest first, as
 * GitHub's.
 *
 *   calendar((daysAgo) => (daysAgo % 7 === 0 ? 1 : 0))   // one contribution a week
 */
export function calendar(count: (daysAgo: number, weekday: number) => number): ContributionDay[] {
	return Array.from({ length: CALENDAR_DAYS }, (_, index) => {
		const daysAgo = CALENDAR_DAYS - 1 - index;
		const day = new Date(LAST_DAY - daysAgo * MS_PER_DAY);
		return { date: day.toISOString().slice(0, 10), count: count(daysAgo, day.getUTCDay()) };
	});
}

/** Nothing given to others' repositories, unless overridden. */
export function openSource(overrides: Partial<OpenSource> = {}): OpenSource {
	return {
		pullRequests: [],
		pullRequestCount: 0,
		mergedCount: 0,
		issues: [],
		issueCount: 0,
		...overrides,
	};
}
