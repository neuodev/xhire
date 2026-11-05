import { newApplicationId, newTransactionId, type Stage } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { applicantProgress, type ProgressColumns, ProgressColumnsSchema } from "@/schemas/progress";

/** Oct 20 2026, when each case is read. */
const NOW = Date.UTC(2026, 9, 20);

/** Oct 25 2026, when an invitation runs out. */
const LATER = Date.UTC(2026, 9, 25);

/** Oct 15 2026, a moment before NOW. */
const EARLIER = Date.UTC(2026, 9, 15);

/** A charge for the stage. */
function charge(stage: Stage, status: "pending" | "settled" | "cancelled") {
	return { id: newTransactionId(), stage, status };
}

/** An application analysis is done with, and nothing else has happened to. */
const ANALYZED: ProgressColumns = {
	charges: [charge("analysis", "settled")],
	screening: null,
	technical: null,
	submission: null,
	assessmentEvaluated: false,
	flagged: false,
};

/** An interview invited until LATER, not joined. */
const INVITED: NonNullable<ProgressColumns["screening"]> = {
	status: "invited",
	expiresAt: LATER,
	startedAt: null,
};

/** A submission assigned at EARLIER, with the steps given. */
function submission(steps: { openedAt?: number; submittedAt?: number; dormantAt?: number }) {
	return {
		applicationId: newApplicationId(),
		assignedAt: EARLIER,
		openedAt: null,
		submittedAt: null,
		repositoryUrl: null,
		dormantAt: null,
		...steps,
	};
}

/** The analysis charge settled, then the charges given. */
function chargedWith(...charges: ReturnType<typeof charge>[]) {
	return [...ANALYZED.charges, ...charges];
}

describe("applicantProgress", () => {
	it.each([
		["no charge", []],
		["a pending charge", [charge("analysis", "pending")]],
		["a cancelled charge", [charge("analysis", "cancelled")]],
	])("reads analysis with %s", (_, charges) => {
		expect(applicantProgress({ ...ANALYZED, charges }, NOW)).toEqual({
			stage: "analysis",
			state: "reading",
		});
	});

	it.each<[string, Partial<ProgressColumns>, Stage, string]>([
		["analyzed", {}, "analysis", "analyzed"],
		["flagged", { flagged: true }, "analysis", "flagged"],
		["invited", { screening: INVITED }, "screening", "invited"],
		["started", { screening: { ...INVITED, startedAt: EARLIER } }, "screening", "started"],
		["invited to technical", { technical: INVITED }, "technical", "invited"],
		[
			"held for screening",
			{ charges: chargedWith(charge("screening", "pending")) },
			"screening",
			"inviting",
		],
		[
			"cancelled for screening",
			{ charges: chargedWith(charge("screening", "cancelled")) },
			"screening",
			"uninvited",
		],
		[
			"held again after a cancelled charge",
			{ charges: chargedWith(charge("screening", "cancelled"), charge("screening", "pending")) },
			"screening",
			"inviting",
		],
		["marked dormant", { screening: { ...INVITED, status: "dormant" } }, "screening", "expired"],
		[
			"past its expiry, not marked yet",
			{ screening: { ...INVITED, expiresAt: EARLIER } },
			"screening",
			"expired",
		],
		["completed", { screening: { ...INVITED, status: "completed" } }, "screening", "completed"],
		["assigned", { submission: submission({}) }, "assessment", "assigned"],
		["opened", { submission: submission({ openedAt: EARLIER }) }, "assessment", "opened"],
		["submitted", { submission: submission({ submittedAt: EARLIER }) }, "assessment", "submitted"],
		[
			"evaluated",
			{ submission: submission({ submittedAt: EARLIER }), assessmentEvaluated: true },
			"assessment",
			"evaluated",
		],
		[
			"dormant over any other step",
			{ submission: submission({ openedAt: EARLIER, dormantAt: EARLIER }) },
			"assessment",
			"dormant",
		],
		[
			"assessed over a dormant screening",
			{ screening: { ...INVITED, status: "dormant" }, submission: submission({}) },
			"assessment",
			"assigned",
		],
		[
			"held for technical over an evaluated assessment",
			{
				charges: chargedWith(charge("technical", "pending")),
				submission: submission({ submittedAt: EARLIER }),
				assessmentEvaluated: true,
			},
			"technical",
			"inviting",
		],
		[
			"cancelled for technical",
			{ charges: chargedWith(charge("technical", "cancelled")) },
			"technical",
			"uninvited",
		],
	])("is %s", (_, columns, stage, state) => {
		expect(applicantProgress({ ...ANALYZED, ...columns }, NOW)).toEqual({ stage, state });
	});
});

describe("ProgressColumnsSchema", () => {
	it("reads the database's columns, dropping the rest of the row", () => {
		const parsed = ProgressColumnsSchema.parse({
			id: "dropped",
			charges: "[]",
			screening: JSON.stringify({ ...INVITED, endReason: null }),
			technical: null,
			submission: null,
			assessmentEvaluated: 0,
			flagged: 1,
		});

		expect(parsed).toEqual({
			charges: [],
			screening: INVITED,
			technical: null,
			submission: null,
			assessmentEvaluated: false,
			flagged: true,
		});
	});
});
