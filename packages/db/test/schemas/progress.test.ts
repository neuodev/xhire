import { newApplicationId, newTransactionId, type Stage } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { applicantProgress, type ProgressColumns, ProgressColumnsSchema } from "@/schemas/progress";

/** Oct 20 2026, when each case is read. */
const NOW = Date.UTC(2026, 9, 20);

/** Oct 25 2026, when an invitation runs out. */
const LATER = Date.UTC(2026, 9, 25);

/** Oct 15 2026, a moment before NOW. */
const EARLIER = Date.UTC(2026, 9, 15);

/** Oct 10 2026, when the candidate applied. */
const APPLIED = Date.UTC(2026, 9, 10);

/** Oct 12 2026, when an interview's invitation was sent. */
const SENT = Date.UTC(2026, 9, 12);

/** A charge for the stage. */
function charge(stage: Stage, status: "pending" | "settled" | "cancelled") {
	return { id: newTransactionId(), stage, status };
}

/** An application analysis is done with, and nothing else has happened to. */
const ANALYZED: ProgressColumns = {
	stage: "analysis",
	createdAt: APPLIED,
	charges: [charge("analysis", "settled")],
	screening: null,
	technical: null,
	assessmentEvaluated: false,
	flagged: false,
};

/** An interview invited at SENT until LATER, not joined. */
const INVITED: NonNullable<ProgressColumns["screening"]> = {
	status: "invited",
	expiresAt: LATER,
	invitedAt: SENT,
	startedAt: null,
};

/** An application at the assessment, assigned at EARLIER, with the steps given. */
function assessed(steps: { openedAt?: number; submittedAt?: number; dormantAt?: number }) {
	return {
		...ANALYZED,
		stage: "assessment" as const,
		submission: {
			applicationId: newApplicationId(),
			assignedAt: EARLIER,
			openedAt: null,
			submittedAt: null,
			repositoryUrl: null,
			dormantAt: null,
			...steps,
		},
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
			since: APPLIED,
		});
	});

	it.each<[string, ProgressColumns, string]>([
		["analyzed", ANALYZED, "analyzed"],
		["flagged", { ...ANALYZED, flagged: true }, "flagged"],
		["invited", { ...ANALYZED, stage: "screening", screening: INVITED }, "invited"],
		[
			"started",
			{ ...ANALYZED, stage: "screening", screening: { ...INVITED, startedAt: EARLIER } },
			"started",
		],
		["invited to technical", { ...ANALYZED, stage: "technical", technical: INVITED }, "invited"],
		[
			"held for screening",
			{ ...ANALYZED, stage: "screening", charges: chargedWith(charge("screening", "pending")) },
			"inviting",
		],
		[
			"cancelled for screening",
			{ ...ANALYZED, stage: "screening", charges: chargedWith(charge("screening", "cancelled")) },
			"uninvited",
		],
		[
			"held again after a cancelled charge",
			{
				...ANALYZED,
				stage: "screening",
				charges: chargedWith(charge("screening", "cancelled"), charge("screening", "pending")),
			},
			"inviting",
		],
		[
			"marked dormant",
			{ ...ANALYZED, stage: "screening", screening: { ...INVITED, status: "dormant" } },
			"expired",
		],
		[
			"past its expiry, not marked yet",
			{ ...ANALYZED, stage: "screening", screening: { ...INVITED, expiresAt: EARLIER } },
			"expired",
		],
		[
			"completed",
			{ ...ANALYZED, stage: "screening", screening: { ...INVITED, status: "completed" } },
			"completed",
		],
		["assigned", assessed({}), "assigned"],
		["opened", assessed({ openedAt: EARLIER }), "opened"],
		["submitted", assessed({ submittedAt: EARLIER }), "submitted"],
		[
			"evaluated",
			{ ...assessed({ submittedAt: EARLIER }), assessmentEvaluated: true },
			"evaluated",
		],
		["dormant over any other step", assessed({ openedAt: EARLIER, dormantAt: EARLIER }), "dormant"],
		[
			"cancelled for technical",
			{ ...ANALYZED, stage: "technical", charges: chargedWith(charge("technical", "cancelled")) },
			"uninvited",
		],
	])("is %s", (_, columns, state) => {
		expect(applicantProgress(columns, NOW)).toMatchObject({ stage: columns.stage, state });
	});

	it.each<[string, ProgressColumns, number | null]>([
		["at the analysis since they applied", ANALYZED, APPLIED],
		["at screening since invited", { ...ANALYZED, stage: "screening", screening: INVITED }, SENT],
		["at technical since invited", { ...ANALYZED, stage: "technical", technical: INVITED }, SENT],
		["at the assessment since assigned it", assessed({}), EARLIER],
		[
			"at screening with no time before the invitation",
			{ ...ANALYZED, stage: "screening", charges: chargedWith(charge("screening", "pending")) },
			null,
		],
	])("is %s", (_, columns, since) => {
		expect(applicantProgress(columns, NOW).since).toBe(since);
	});
});

describe("ProgressColumnsSchema", () => {
	/** The database's columns for an application at `stage`, as D1 gives them. */
	const columns = (stage: Stage, submission: string | null) => ({
		id: "dropped",
		stage,
		createdAt: APPLIED,
		charges: "[]",
		screening: JSON.stringify({ ...INVITED, endReason: null }),
		technical: null,
		submission,
		assessmentEvaluated: 0,
		flagged: 1,
	});

	it("reads the database's columns, dropping the rest of the row", () => {
		expect(ProgressColumnsSchema.parse(columns("screening", null))).toEqual({
			stage: "screening",
			createdAt: APPLIED,
			charges: [],
			screening: INVITED,
			technical: null,
			assessmentEvaluated: false,
			flagged: true,
		});
	});

	it("reads the submission at the assessment, and refuses that stage without one", () => {
		const submission = assessed({}).submission;

		expect(
			ProgressColumnsSchema.parse(columns("assessment", JSON.stringify(submission))),
		).toMatchObject({ stage: "assessment", submission });
		expect(ProgressColumnsSchema.safeParse(columns("assessment", null)).success).toBe(false);
	});
});
