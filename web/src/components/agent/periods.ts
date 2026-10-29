import type { AgentSession } from "@xhire/db/schemas";

/**
 * The recruiter's sessions by when they last moved, as Linear and ChatGPT group a history of
 * chats: today, yesterday, the 7 days before, then the rest. Plain, so it is tested on its own.
 */

/** When a session last moved, by calendar day in the recruiter's own time zone. */
export type Period = "today" | "yesterday" | "week" | "older";

/** A period and its sessions, in the order they came (latest first), for a menu's group. */
export type PeriodGroup = { value: Period; items: AgentSession[] };

/** The periods in the order the menu lists them, latest first. */
const PERIODS: readonly Period[] = ["today", "yesterday", "week", "older"];

/** How many days back, from the start of today, each period begins: the last one ends the week. */
const DAYS_BACK: Record<Exclude<Period, "older">, number> = { today: 0, yesterday: 1, week: 7 };

/**
 * The midnight `days` calendar days before `now`'s, in local time; by the calendar, not by 24h
 * steps, so a day an hour short or long (daylight saving) still starts at midnight.
 *   now Oct 29, 21:40 → days 0: Oct 29, 00:00;  days 1: Oct 28, 00:00;  days 7: Oct 22, 00:00
 */
function midnight(now: Date, days: number): number {
	const day = new Date(now);
	day.setHours(0, 0, 0, 0);
	day.setDate(day.getDate() - days);
	return day.getTime();
}

/**
 * The period a session last moved in: the first whose start it is at or after, the rest older.
 *   now Oct 29, 21:40: Oct 29, 08:00 → today;  Oct 28, 23:59 → yesterday;
 *   Oct 22, 00:00 → week;  Oct 21, 23:59 → older
 */
export function periodOf(updatedAt: number, now: Date): Period {
	const period = PERIODS.find(
		(candidate) => candidate !== "older" && updatedAt >= midnight(now, DAYS_BACK[candidate]),
	);
	if (period === undefined) return "older";
	return period;
}

/**
 * The sessions in their periods, latest period first, each keeping the sessions' own order; a
 * period with none is left out, so the menu shows no empty heading.
 *   [today's, last week's] → [{ today: [today's] }, { week: [last week's] }]
 */
export function byPeriod(sessions: readonly AgentSession[], now: Date): PeriodGroup[] {
	return PERIODS.map((value) => ({
		value,
		items: sessions.filter((session) => periodOf(session.updatedAt, now) === value),
	})).filter((group) => group.items.length > 0);
}
