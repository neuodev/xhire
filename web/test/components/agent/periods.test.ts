import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { AgentSession } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { byPeriod, periodOf } from "@/components/agent/periods";

/** "Now" for every test: Oct 29, 2026, 21:40, local time. */
const NOW = new Date(2026, 9, 29, 21, 40);

/** A local time on a day of October 2026. */
function at(day: number, hours: number, minutes = 0): number {
	return new Date(2026, 9, day, hours, minutes).getTime();
}

/** Every session's recruiter, in Clerk's shape: a prefix and 27 base62 characters. */
const ORG_ID = OrgIdSchema.parse("org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa");
const USER_ID = UserIdSchema.parse("user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa");

/** A session that last moved at `updatedAt`. */
function session(id: string, updatedAt: number): AgentSession {
	return {
		id,
		orgId: ORG_ID,
		userId: USER_ID,
		title: null,
		createdAt: updatedAt,
		updatedAt,
	};
}

describe("periodOf", () => {
	it("puts a session from since midnight in today", () => {
		expect(periodOf(at(29, 0), NOW)).toBe("today");
		expect(periodOf(at(29, 8), NOW)).toBe("today");
	});

	it("puts one from the calendar day before in yesterday, however late", () => {
		expect(periodOf(at(28, 23, 59), NOW)).toBe("yesterday");
		expect(periodOf(at(28, 0), NOW)).toBe("yesterday");
	});

	it("puts one from the 7 days before today in the week", () => {
		expect(periodOf(at(27, 12), NOW)).toBe("week");
		expect(periodOf(at(22, 0), NOW)).toBe("week");
	});

	it("puts anything earlier in older", () => {
		expect(periodOf(at(21, 23, 59), NOW)).toBe("older");
		expect(periodOf(new Date(2025, 0, 1).getTime(), NOW)).toBe("older");
	});
});

describe("byPeriod", () => {
	it("groups the sessions latest period first, keeping their order inside each", () => {
		const sessions = [
			session("a", at(29, 20)),
			session("b", at(29, 9)),
			session("c", at(25, 9)),
			session("d", at(1, 9)),
		];
		expect(byPeriod(sessions, NOW)).toEqual([
			{ value: "today", items: [sessions.at(0), sessions.at(1)] },
			{ value: "week", items: [sessions.at(2)] },
			{ value: "older", items: [sessions.at(3)] },
		]);
	});

	it("lists no group for no sessions", () => {
		expect(byPeriod([], NOW)).toEqual([]);
	});
});
