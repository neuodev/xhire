/**
 * The calendar and the clock a post is scheduled with, in the writer's own time zone (the
 * browser's): a day is "YYYY-MM-DD", a month "YYYY-MM", a time "HH:MM" on the half hour, and the
 * moment they make is ms since the epoch, as the post keeps it.
 *
 *   momentOf("2026-10-30", "09:00") → 30 October 2026, 9:00 where the writer is
 *   monthWeeks("2026-10")           → [[null, null, null, null, "2026-10-01", …], …]
 *   firstSchedule(now)              → tomorrow at 09:00
 */
import { z } from "zod";

/** Minutes between the times the schedule offers: on the hour and the half hour. */
export const TIME_STEP_MINUTES = 30;

/** Minutes in an hour. */
const MINUTES_PER_HOUR = 60;

/** Minutes in a day. */
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/** The hour a new schedule starts at: 9 in the morning, when people start reading. */
export const FIRST_HOUR = 9;

/** Days in a week, a calendar's columns. */
const WEEK_DAYS = 7;

/** A day and a time a post is scheduled for. */
export type Schedule = {
	/** The local day, "YYYY-MM-DD": "2026-10-31". */
	day: string;
	/** The local time on the half hour, "HH:MM": "09:00". */
	time: string;
};

/** Two digits: 9 → "09". */
function pad(value: number): string {
	return String(value).padStart(2, "0");
}

/**
 * Every time of day the schedule offers, a step apart, from midnight.
 *   → ["00:00", "00:30", "01:00", …, "23:30"]
 */
export function dayTimes(): string[] {
	/**
	 * A time per step in the day, each the minutes since midnight it is, as hours and minutes.
	 *   1440 / 30 = 48 times;  the 4th (index 3) → 3 × 30 = 90 minutes → "01:30"
	 */
	return Array.from({ length: MINUTES_PER_DAY / TIME_STEP_MINUTES }, (_, index) => {
		const minutes = index * TIME_STEP_MINUTES;
		return `${pad(Math.floor(minutes / MINUTES_PER_HOUR))}:${pad(minutes % MINUTES_PER_HOUR)}`;
	});
}

/** The local day a moment falls on: 30 October 2026, 23:59 → "2026-10-30". */
export function dayOf(moment: number): string {
	const date = new Date(moment);

	/** The day's parts, its month counted from 1 where Date counts from 0: October (9) → "10". */
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The local time of a moment, back to its step, as the schedule offers it.
 *   9:00 → "09:00";  9:44 → "09:30"
 */
export function timeOf(moment: number): string {
	const date = new Date(moment);

	/** The minutes, back to the step they are in: 44 − 44 % 30 = 30;  15 − 15 % 30 = 0. */
	const minutes = date.getMinutes() - (date.getMinutes() % TIME_STEP_MINUTES);

	return `${pad(date.getHours())}:${pad(minutes)}`;
}

/** The month a day is in: "2026-10-30" → "2026-10". */
export function monthOf(day: string): string {
	return day.slice(0, "YYYY-MM".length);
}

/** A whole number written in digits: "09" → 9. */
const Digits = z.coerce.number().int();

/** A day, as the calendar writes one: "2026-10-30". */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A time, as the schedule writes one: "09:30". */
const TIME = /^\d{2}:\d{2}$/;

/** The year, month (1 to 12) and date a "YYYY-MM-DD" names; throws for anything else. */
function partsOf(day: string): { year: number; month: number; date: number } {
	if (!DAY.test(day)) throw new Error(`Not a day: ${day}`);

	/** Its three numbers, read from the text between the dashes: "2026-10-30" → 2026, 10, 30. */
	const [year, month, date] = z.tuple([Digits, Digits, Digits]).parse(day.split("-"));
	return { year, month, date };
}

/**
 * The moment a local day and time make, in ms since the epoch; throws for what is not a day or a
 * time.
 *   ("2026-10-30", "09:00") → new Date(2026, 9, 30, 9, 0)'s time
 */
export function momentOf(day: string, time: string): number {
	const { year, month, date } = partsOf(day);
	if (!TIME.test(time)) throw new Error(`Not a time: ${time}`);

	/** The time's hours and minutes, read from either side of its colon: "09:30" → 9, 30. */
	const [hours, minutes] = z.tuple([Digits, Digits]).parse(time.split(":"));

	/** The local moment, its month counted from 0 as Date counts: October (10) → 9. */
	return new Date(year, month - 1, date, hours, minutes).getTime();
}

/**
 * The month a number of months away, through the years.
 *   ("2026-10", 1) → "2026-11";  ("2026-12", 1) → "2027-01";  ("2026-01", -1) → "2025-12"
 */
export function shiftMonth(month: string, by: number): string {
	const { year, month: index } = partsOf(`${month}-01`);

	/**
	 * The shifted month's 1st, Date carrying a month past either end of the year into the next or
	 * the last: ("2026-12", 1) → new Date(2026, 12, 1), which is 1 January 2027.
	 */
	const shifted = new Date(year, index - 1 + by, 1);
	return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}`;
}

/**
 * A month's days as a calendar shows them, in weeks from Sunday, with null for the days of the
 * months around it that fill its first and last weeks.
 *   "2026-10" (a Thursday the 1st, 31 days) →
 *   [[null, null, null, null, "2026-10-01", "2026-10-02", "2026-10-03"], …,
 *    ["2026-10-25", …, "2026-10-31"]]
 */
export function monthWeeks(month: string): (string | null)[][] {
	const { year, month: index } = partsOf(`${month}-01`);

	/**
	 * The blanks before the 1st, one per weekday from Sunday to it, and the month's length, the
	 * date of the day before the next month's 1st (Date's day 0).
	 *   "2026-10": the 1st a Thursday → 4 blanks;  new Date(2026, 10, 0) is 31 October → 31 days
	 */
	const lead = new Date(year, index - 1, 1).getDay();
	const length = new Date(year, index, 0).getDate();

	/** The blanks, then every day of the month: "2026-10" → 4 nulls, "2026-10-01" … "2026-10-31". */
	const days = [
		...Array.from({ length: lead }, () => null),
		...Array.from({ length }, (_, offset) => `${month}-${pad(offset + 1)}`),
	];

	/**
	 * The blanks after the last day, as many as fill its week, none when it ends on a Saturday.
	 *   "2026-10": 4 + 31 = 35 cells → (7 − 35 % 7) % 7 = 0;  "2026-11": 0 + 30 → (7 − 2) % 7 = 5
	 */
	const trail = (WEEK_DAYS - (days.length % WEEK_DAYS)) % WEEK_DAYS;
	const cells = [...days, ...Array.from({ length: trail }, () => null)];

	/** The cells cut into weeks, seven at a time: 35 cells → 5 weeks, cells 0–6, 7–13, …, 28–34. */
	return Array.from({ length: cells.length / WEEK_DAYS }, (_, week) =>
		cells.slice(week * WEEK_DAYS, (week + 1) * WEEK_DAYS),
	);
}

/**
 * Where a new schedule starts: tomorrow at FIRST_HOUR, in the writer's time zone.
 *   (30 October 2026, 15:20) → { day: "2026-10-31", time: "09:00" }
 */
export function firstSchedule(now: number): Schedule {
	const today = new Date(now);

	/**
	 * Tomorrow's midnight, Date carrying a day past the month's end into the next month:
	 *   31 October 2026 → new Date(2026, 9, 32), which is 1 November 2026
	 */
	const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
	return { day: dayOf(tomorrow.getTime()), time: `${pad(FIRST_HOUR)}:00` };
}

/**
 * Where a post's schedule opens: when it is scheduled for, if that is still to come; else a new
 * one (firstSchedule).
 *   (next Monday 10:00, now) → { day: "<Monday>", time: "10:00" };  (null, now) → tomorrow 09:00
 */
export function scheduleFrom(publishAt: number | null, now: number): Schedule {
	if (publishAt === null || publishAt <= now) return firstSchedule(now);
	return { day: dayOf(publishAt), time: timeOf(publishAt) };
}
