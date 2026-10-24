import { describe, expect, it } from "vitest";

import {
	dayOf,
	dayTimes,
	FIRST_HOUR,
	firstSchedule,
	momentOf,
	monthOf,
	monthWeeks,
	scheduleFrom,
	shiftMonth,
	TIME_STEP_MINUTES,
	timeOf,
} from "@/blog/schedule";

/**
 * A moment in the local time zone, as the writer's browser makes one: an ISO date and time
 * without a zone is read as local. "2026-10-30T09:44" is 30 October 2026, 9:44 here.
 */
function local(text: string): number {
	return new Date(text).getTime();
}

describe("dayTimes", () => {
	it("offers every time of day a step apart, from midnight", () => {
		const times = dayTimes();

		expect(times).toHaveLength((24 * 60) / TIME_STEP_MINUTES);
		expect(times.slice(0, 3)).toEqual(["00:00", "00:30", "01:00"]);
		expect(times.at(-1)).toBe("23:30");
	});
});

describe("dayOf and timeOf", () => {
	it("give a moment's local day and its time, back to its step", () => {
		expect(dayOf(local("2026-10-30T23:59"))).toBe("2026-10-30");
		expect(dayOf(local("2026-01-05T00:00"))).toBe("2026-01-05");
		expect(timeOf(local("2026-10-30T09:00"))).toBe("09:00");
		expect(timeOf(local("2026-10-30T09:44"))).toBe("09:30");
	});
});

describe("momentOf", () => {
	it("makes the moment of a local day and time", () => {
		expect(momentOf("2026-10-30", "09:30")).toBe(local("2026-10-30T09:30"));
		expect(momentOf("2026-01-01", "00:00")).toBe(local("2026-01-01T00:00"));
	});

	it("throws for what is not a day or a time", () => {
		expect(() => momentOf("30/10/2026", "09:00")).toThrow();
		expect(() => momentOf("2026-10-30", "9am")).toThrow();
	});
});

describe("monthOf and shiftMonth", () => {
	it("give a day's month, and the month some months away, through the years", () => {
		expect(monthOf("2026-10-30")).toBe("2026-10");
		expect(shiftMonth("2026-10", 1)).toBe("2026-11");
		expect(shiftMonth("2026-12", 1)).toBe("2027-01");
		expect(shiftMonth("2026-01", -1)).toBe("2025-12");
	});
});

describe("monthWeeks", () => {
	it("lays a month out in weeks from Sunday, the days around it empty", () => {
		// October 2026 starts on a Thursday and has 31 days.
		const weeks = monthWeeks("2026-10");

		expect(weeks).toHaveLength(5);
		expect(weeks.at(0)).toEqual([null, null, null, null, "2026-10-01", "2026-10-02", "2026-10-03"]);
		expect(weeks.at(-1)).toEqual([
			"2026-10-25",
			"2026-10-26",
			"2026-10-27",
			"2026-10-28",
			"2026-10-29",
			"2026-10-30",
			"2026-10-31",
		]);
	});

	it("leaves the last week's end empty when the month stops before Saturday", () => {
		// February 2026 starts on a Sunday and has 28 days: four full weeks, none to fill.
		expect(monthWeeks("2026-02")).toHaveLength(4);
		// November 2026 starts on a Sunday and ends on a Monday.
		expect(monthWeeks("2026-11").at(-1)).toEqual([
			"2026-11-29",
			"2026-11-30",
			null,
			null,
			null,
			null,
			null,
		]);
	});
});

describe("firstSchedule and scheduleFrom", () => {
	const now = local("2026-10-30T15:20");
	const tomorrow = { day: "2026-10-31", time: `0${FIRST_HOUR}:00` };

	it("starts a new schedule tomorrow at the first hour, through the month's end", () => {
		expect(firstSchedule(now)).toEqual(tomorrow);
		expect(firstSchedule(local("2026-12-31T08:00"))).toEqual({ day: "2027-01-01", time: "09:00" });
	});

	it("opens on the post's schedule while it is to come, else on a new one", () => {
		expect(scheduleFrom(local("2026-11-02T10:00"), now)).toEqual({
			day: "2026-11-02",
			time: "10:00",
		});
		expect(scheduleFrom(local("2026-10-01T00:00"), now)).toEqual(tomorrow);
		expect(scheduleFrom(null, now)).toEqual(tomorrow);
	});
});
