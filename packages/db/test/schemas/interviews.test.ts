import { ApplicationIdSchema, InterviewIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { type Interview, interviewStanding } from "@/schemas/interviews";

/** Oct 20 and Oct 25, 2026, in ms since the epoch. */
const OCT_20 = Date.UTC(2026, 9, 20);
const OCT_25 = Date.UTC(2026, 9, 25);

/** A screening interview, invited until Oct 25, as `overrides` change it. */
function interview(overrides: Partial<Interview> = {}): Interview {
	return {
		id: InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c"),
		applicationId: ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90"),
		kind: "screening",
		status: "invited",
		plan: "interviews/0b6f/7c1e/plan.json",
		invitedAt: OCT_20,
		expiresAt: OCT_25,
		startedAt: null,
		endedAt: null,
		endReason: null,
		...overrides,
	};
}

describe("interviewStanding", () => {
	it.each<[string, Interview | null, number, string]>([
		["no interview: not invited", null, OCT_20, "not-invited"],
		["invited, before it expires: open", interview(), OCT_20, "open"],
		[
			"invited, once it expires, before the engine marks it: expired",
			interview(),
			OCT_25,
			"expired",
		],
		["expired", interview({ status: "expired", endedAt: OCT_25 }), OCT_20, "expired"],
		[
			"completed",
			interview({ status: "completed", endedAt: OCT_20, endReason: "covered" }),
			OCT_20,
			"completed",
		],
	])("%s", (_, given, now, standing) => {
		expect(interviewStanding(given, now)).toBe(standing);
	});
});
