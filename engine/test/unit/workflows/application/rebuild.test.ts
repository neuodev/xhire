import {
	ApplicationIdSchema,
	asTransactionId,
	InterviewIdSchema,
	JobIdSchema,
} from "@xhire/common";
import type { ApplicationFullState, StoredCharge } from "@xhire/db/node";
import { describe, expect, it } from "vitest";

import { rebuildState } from "@/workflows/application/rebuild";
import { MAX_REMINDERS, REMINDER_INTERVAL_MS } from "@/workflows/application/state";

const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const interviewId = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
const chargeId = asTransactionId("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

/** When the assessment was assigned, and when the candidate opened it, in ms. */
const ASSIGNED_AT = 1_000;
const OPENED_AT = 2_000;

/** The repository the candidate submitted. */
const REPOSITORY = "https://github.com/galal/rate-limiter";

/** A day, in ms. */
const DAY_MS = 86_400_000;

/** An hour, in ms. */
const HOUR_MS = 3_600_000;

/** An interview's row as invited at ASSIGNED_AT, nobody having started. */
const INVITED = {
	status: "invited",
	id: interviewId,
	invitedAt: ASSIGNED_AT,
	startedAt: null,
	leftAt: null,
} as const;

/** A charge for the stage, under the test's charge id. */
function makeCharge(stage: StoredCharge["stage"], status: StoredCharge["status"]): StoredCharge {
	return { id: chargeId, stage, status };
}

/** Candidate analysis, paid for: the candidate is analyzed. */
const ANALYZED = makeCharge("analysis", "settled");

/** What D1 holds of an application the candidate has only just applied with. */
const NOTHING_DONE: ApplicationFullState = {
	applicationId,
	jobId,
	charges: [],
	screening: null,
	technical: null,
	submission: null,
	evaluated: false,
	flagged: false,
};

/** An assessment assigned, and whatever the test adds to it. */
function makeSubmission(
	overrides: Partial<NonNullable<ApplicationFullState["submission"]>> = {},
): ApplicationFullState["submission"] {
	return {
		applicationId,
		assignedAt: ASSIGNED_AT,
		openedAt: null,
		submittedAt: null,
		repositoryUrl: null,
		dormantAt: null,
		...overrides,
	};
}

/** An assessment submitted. */
const SUBMITTED = makeSubmission({
	openedAt: OPENED_AT,
	submittedAt: 3_000,
	repositoryUrl: REPOSITORY,
});

/** The stage rebuilt from this much of D1, at ASSIGNED_AT unless the test says otherwise. */
function rebuildStage(held: Partial<ApplicationFullState>, now = ASSIGNED_AT) {
	const dbState = { ...NOTHING_DONE, ...held };
	return rebuildState({ dbState, now }).stage;
}

describe("rebuildState", () => {
	it("names the application, and has the candidate read first with nothing done", () => {
		expect(rebuildState({ dbState: NOTHING_DONE, now: 1 })).toEqual({
			applicationId,
			jobId,
			stage: { name: "analysis", status: "reading" },
			reported: null,
		});
	});

	it.each(["pending", "cancelled"] as const)(
		"screens them again while candidate analysis's charge is %s",
		(status) => {
			const charges = [makeCharge("analysis", status)];

			expect(rebuildStage({ charges })).toEqual({ name: "analysis", status: "reading" });
		},
	);

	it("has them wait for the job once candidate analysis is settled", () => {
		expect(rebuildStage({ charges: [ANALYZED] })).toEqual({ name: "analysis", status: "analyzed" });
	});

	it("leaves them flagged once candidate analysis is settled and their score raised a flag", () => {
		expect(rebuildStage({ charges: [ANALYZED], flagged: true })).toEqual({
			name: "analysis",
			status: "flagged",
		});
	});

	it("has them invited once the job advanced them and the interview's charge is held", () => {
		expect(rebuildStage({ charges: [ANALYZED, makeCharge("screening", "pending")] })).toEqual({
			name: "screening",
			interview: { status: "inviting" },
		});
	});

	it.each(["screening", "technical"] as const)(
		"rebuilds the %s interview from its row and its charge",
		(name) => {
			const row = name;
			const stage = name;
			const pending = [ANALYZED, makeCharge(stage, "pending")];
			const completed = { status: "completed", id: interviewId, endReason: "covered" } as const;
			const dormant = { status: "dormant", id: interviewId } as const;

			expect(rebuildStage({ charges: pending, [row]: INVITED })).toEqual({
				name,
				interview: {
					status: "invited",
					id: interviewId,
					chargeId,
					reminders: 0,
					followUps: 0,
					lookAt: ASSIGNED_AT,
					due: true,
					again: false,
					unknownSince: null,
				},
			});
			expect(rebuildStage({ charges: pending, [row]: completed })).toEqual({
				name,
				interview: { status: "settling", id: interviewId, chargeId, reason: "covered" },
			});
			expect(
				rebuildStage({ charges: [ANALYZED, makeCharge(stage, "settled")], [row]: completed }),
			).toEqual({
				name,
				interview: { status: "completed", id: interviewId, reason: "covered" },
			});
			expect(rebuildStage({ charges: pending, [row]: dormant })).toEqual({
				name,
				interview: { status: "cancelling", id: interviewId, chargeId },
			});
			expect(
				rebuildStage({ charges: [ANALYZED, makeCharge(stage, "cancelled")], [row]: dormant }),
			).toEqual({
				name,
				interview: { status: "dormant", id: interviewId },
			});
		},
	);

	it("rebuilds a started interview as started, a look due straight away", () => {
		const screening = { ...INVITED, startedAt: ASSIGNED_AT };
		const charges = [ANALYZED, makeCharge("screening", "pending")];

		expect(rebuildStage({ charges, screening })).toMatchObject({
			interview: { status: "started", due: true },
		});
	});

	it("counts the sends the clock says have gone, so a restart never repeats one", () => {
		const charges = [ANALYZED, makeCharge("screening", "pending")];
		const now = ASSIGNED_AT + 5 * DAY_MS;
		const gone = { ...INVITED, startedAt: ASSIGNED_AT, leftAt: now - 2 * HOUR_MS };

		expect(rebuildStage({ charges, screening: gone }, now)).toMatchObject({
			interview: { reminders: 2, followUps: 1, lookAt: now },
		});
	});

	it("leaves alone a technical invitation with no charge, which no run follows", () => {
		expect(rebuildStage({ charges: [ANALYZED], technical: INVITED })).toEqual({
			name: "analysis",
			status: "analyzed",
		});
	});

	it("invites again to a screening interview whose row has no charge", () => {
		expect(rebuildStage({ charges: [ANALYZED], screening: INVITED })).toEqual({
			name: "screening",
			interview: { status: "inviting" },
		});
	});

	it("reads the screening interview with no row by its charge: not invited only once cancelled", () => {
		const stage = "screening";

		expect(rebuildStage({ charges: [ANALYZED, makeCharge(stage, "pending")] })).toEqual({
			name: "screening",
			interview: { status: "inviting" },
		});
		expect(rebuildStage({ charges: [ANALYZED, makeCharge(stage, "cancelled")] })).toEqual({
			name: "screening",
			interview: { status: "uninvited" },
		});
	});

	it("reads the technical interview with no row by its charge: begun once one is held", () => {
		const stage = "technical";

		expect(rebuildStage({ charges: [ANALYZED, makeCharge(stage, "pending")] })).toEqual({
			name: "technical",
			interview: { status: "inviting" },
		});
		expect(rebuildStage({ charges: [ANALYZED, makeCharge(stage, "cancelled")] })).toEqual({
			name: "technical",
			interview: { status: "uninvited" },
		});
	});

	it("takes a stage held again after a cancelled charge as held", () => {
		const stage = "technical";
		const charges = [ANALYZED, makeCharge(stage, "cancelled"), makeCharge(stage, "pending")];

		expect(rebuildStage({ charges })).toEqual({
			name: "technical",
			interview: { status: "inviting" },
		});
	});

	it("takes the latest stage D1 has any sign of, and only that one", () => {
		const screening = { status: "completed", id: interviewId, endReason: "covered" } as const;

		expect(rebuildStage({ charges: [ANALYZED], screening, submission: SUBMITTED })).toEqual({
			name: "assessment",
			assessment: { status: "holding" },
		});
	});

	it("reminds to start from the assignment, counting the reminders already due on the clock", () => {
		const held = { charges: [ANALYZED], submission: makeSubmission() };

		expect(rebuildStage(held)).toEqual({
			name: "assessment",
			assessment: {
				status: "invited",
				type: "start",
				since: ASSIGNED_AT,
				reminders: 0,
				due: false,
				dormant: false,
			},
		});
		expect(rebuildStage(held, ASSIGNED_AT + 2.5 * REMINDER_INTERVAL_MS)).toMatchObject({
			assessment: { reminders: 2 },
		});
		expect(rebuildStage(held, ASSIGNED_AT + 10 * REMINDER_INTERVAL_MS)).toMatchObject({
			assessment: { reminders: MAX_REMINDERS },
		});
	});

	it("reminds to submit from the opening", () => {
		const held = { charges: [ANALYZED], submission: makeSubmission({ openedAt: OPENED_AT }) };

		expect(rebuildStage(held, OPENED_AT + REMINDER_INTERVAL_MS)).toMatchObject({
			assessment: { type: "submit", since: OPENED_AT, reminders: 1 },
		});
	});

	it("reads a dormant assessment as out of reminders", () => {
		const held = { charges: [ANALYZED], submission: makeSubmission({ dormantAt: 3_000 }) };

		expect(rebuildStage(held)).toMatchObject({
			assessment: { dormant: true, reminders: MAX_REMINDERS, due: false },
		});
	});

	it("reads a submitted assessment by its evaluation and its charge", () => {
		const submission = SUBMITTED;
		const pending = [ANALYZED, makeCharge("assessment", "pending")];

		expect(rebuildStage({ charges: [ANALYZED], submission })).toMatchObject({
			assessment: { status: "holding" },
		});
		expect(rebuildStage({ charges: pending, submission })).toMatchObject({
			assessment: { status: "archiving", chargeId },
		});
		expect(rebuildStage({ charges: pending, submission, evaluated: true })).toMatchObject({
			assessment: { status: "evaluating", chargeId },
		});
		expect(
			rebuildStage({
				charges: [ANALYZED, makeCharge("assessment", "settled")],
				submission,
				evaluated: true,
			}),
		).toMatchObject({ assessment: { status: "evaluated" } });
		// Nothing could be read of it: evaluated, its charge cancelled.
		expect(
			rebuildStage({
				charges: [ANALYZED, makeCharge("assessment", "cancelled")],
				submission,
				evaluated: true,
			}),
		).toMatchObject({ assessment: { status: "evaluated" } });
	});
});
