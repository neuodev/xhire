import { asTransactionId, InterviewIdSchema } from "@xhire/common";
import type { ApplicantState } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { readStanding } from "@/workflows/application/standing";
import type { AssessmentRunState, InterviewRunState } from "@/workflows/application/state";

const id = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** What a live interview holds, its status apart. */
const LIVE = {
	id,
	reminderCount: 0,
	followUpCount: 0,
	lookAt: 1,
	due: false,
	again: false,
	unknownSince: null,
};

/** What an invited assessment holds, its type and dormancy apart. */
const INVITED = { status: "invited", since: 1, reminderCount: 0, due: false } as const;

describe("readStanding", () => {
	it.each([
		["reading", "reading"],
		["unread", "reading"],
		["analyzed", "analyzed"],
		["flagged", "flagged"],
	] as const)("shows analysis, %s as %s", (status, state) => {
		expect(readStanding({ name: "analysis", status })).toEqual({ stage: "analysis", state });
	});

	it("shows analysis writing its summaries as still reading, whatever its rest", () => {
		expect(readStanding({ name: "analysis", status: "summarizing", rest: "flagged" })).toEqual({
			stage: "analysis",
			state: "reading",
		});
	});

	it.each<[InterviewRunState, ApplicantState]>([
		[{ status: "inviting" }, "inviting"],
		[{ status: "uninvited" }, "uninvited"],
		[{ status: "invited", ...LIVE }, "invited"],
		[{ status: "started", ...LIVE }, "started"],
		[{ status: "evaluating", id, reason: "covered", since: 1 }, "completed"],
		[{ status: "summarizing", id, reason: "covered", rest: "evaluated" }, "completed"],
		[{ status: "rendering", id, reason: "covered", rest: "evaluated" }, "completed"],
		[{ status: "evaluated", id, reason: "covered" }, "completed"],
		[{ status: "abandoned", id, reason: "candidate-left" }, "completed"],
		[{ status: "completed", id, reason: "covered" }, "completed"],
		[{ status: "cancelling", id }, "expired"],
		[{ status: "dormant", id }, "expired"],
	])("shows an interview %o as %s, at either stage", (interview, state) => {
		expect(readStanding({ name: "screening", interview })).toEqual({ stage: "screening", state });
		expect(readStanding({ name: "technical", interview })).toEqual({ stage: "technical", state });
	});

	it.each<[AssessmentRunState, ApplicantState]>([
		[{ status: "inviting" }, "assigned"],
		[{ ...INVITED, type: "start", dormant: false }, "assigned"],
		[{ ...INVITED, type: "submit", dormant: false }, "opened"],
		[{ ...INVITED, type: "submit", dormant: true }, "dormant"],
		[{ status: "pulling" }, "submitted"],
		[{ status: "submitted" }, "submitted"],
		[{ status: "holding" }, "submitted"],
		[{ status: "evaluating", chargeId: asTransactionId(id) }, "submitted"],
		[{ status: "summarizing" }, "submitted"],
		[{ status: "evaluated" }, "evaluated"],
	])("shows an assessment %o as %s", (assessment, state) => {
		expect(readStanding({ name: "assessment", assessment })).toEqual({
			stage: "assessment",
			state,
		});
	});
});
