import {
	ApplicationIdSchema,
	asTransactionId,
	INTERVIEW_END_REASONS,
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

/** The key of an interview's final video, once built. */
const VIDEO = "applications/0b6f/interviews/screening/final.mp4";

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
	assessmentEvaluated: false,
	screeningEvaluated: false,
	technicalEvaluated: false,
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
			lastReportedPhase: null,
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
		"rebuilds the %s interview from a row not ended, charged at the join or not",
		(name) => {
			const row = name;
			const stage = name;
			const pending = [ANALYZED, makeCharge(stage, "pending")];
			const dormant = { status: "dormant", id: interviewId } as const;

			expect(rebuildStage({ charges: [ANALYZED], [row]: INVITED })).toEqual(
				rebuildStage({ charges: pending, [row]: INVITED }),
			);
			expect(rebuildStage({ charges: pending, [row]: INVITED })).toEqual({
				name,
				interview: {
					status: "invited",
					id: interviewId,
					reminderCount: 0,
					followUpCount: 0,
					lookAt: ASSIGNED_AT,
					due: true,
					again: false,
					unknownSince: null,
				},
			});
			expect(rebuildStage({ charges: pending, [row]: dormant })).toEqual({
				name,
				interview: { status: "cancelling", id: interviewId },
			});
			expect(
				rebuildStage({ charges: [ANALYZED, makeCharge(stage, "cancelled")], [row]: dormant }),
			).toEqual({
				name,
				interview: { status: "dormant", id: interviewId },
			});
		},
	);

	it.each(INTERVIEW_END_REASONS)(
		"evaluates a screening interview ended %s with its charge pending, whatever is on file",
		(endReason) => {
			const charges = [ANALYZED, makeCharge("screening", "pending")];
			const screening = { status: "completed", id: interviewId, endReason, video: VIDEO } as const;
			const interview = {
				status: "evaluating",
				id: interviewId,
				since: ASSIGNED_AT,
				reason: endReason,
			};

			expect(rebuildStage({ charges, screening })).toEqual({ name: "screening", interview });
			expect(rebuildStage({ charges, screening, screeningEvaluated: true })).toEqual({
				name: "screening",
				interview,
			});
		},
	);

	it.each([
		[true, "covered", "settled", "evaluated"],
		[true, "out-of-time", "settled", "evaluated"],
		[true, "candidate-left", "settled", "abandoned"],
		[true, "candidate-asked", "settled", "abandoned"],
		[false, "covered", "cancelled", "completed"],
		[false, "out-of-time", "cancelled", "completed"],
		[false, "candidate-left", "cancelled", "completed"],
		[false, "candidate-asked", "cancelled", "completed"],
	] as const)(
		"rests a screening interview with Clef's answer %s, ended %s, its charge %s, at %s",
		(screeningEvaluated, endReason, charge, status) => {
			const charges = [ANALYZED, makeCharge("screening", charge)];
			const screening = { status: "completed", id: interviewId, endReason, video: VIDEO } as const;

			expect(rebuildStage({ charges, screening, screeningEvaluated })).toEqual({
				name: "screening",
				interview: { status, id: interviewId, reason: endReason },
			});
		},
	);

	it.each([
		[true, "covered", "evaluated"],
		[true, "candidate-left", "abandoned"],
		[false, "covered", "completed"],
	] as const)(
		"renders a screening interview with no video first, Clef's answer %s, ended %s, to rest at %s",
		(screeningEvaluated, endReason, rest) => {
			const charges = [ANALYZED, makeCharge("screening", "settled")];
			const screening = { status: "completed", id: interviewId, endReason, video: null } as const;

			expect(rebuildStage({ charges, screening, screeningEvaluated })).toEqual({
				name: "screening",
				interview: { status: "rendering", id: interviewId, reason: endReason, rest },
			});
		},
	);

	it("evaluates a technical interview ended with its charge pending, and rests one by its report", () => {
		const technical = {
			status: "completed",
			id: interviewId,
			endReason: "candidate-left",
			video: VIDEO,
		} as const;
		const reason = "candidate-left";
		const pending = [ANALYZED, makeCharge("technical", "pending")];
		const settled = [ANALYZED, makeCharge("technical", "settled")];

		expect(rebuildStage({ charges: pending, technical })).toEqual({
			name: "technical",
			interview: { status: "evaluating", id: interviewId, since: ASSIGNED_AT, reason },
		});
		expect(rebuildStage({ charges: settled, technical, technicalEvaluated: true })).toEqual({
			name: "technical",
			interview: { status: "abandoned", id: interviewId, reason },
		});
		expect(
			rebuildStage({
				charges: settled,
				technical: { ...technical, video: null },
				technicalEvaluated: true,
			}),
		).toEqual({
			name: "technical",
			interview: { status: "rendering", id: interviewId, reason, rest: "abandoned" },
		});
		// Settled with no report, as an older build left it: it rests where it did.
		expect(rebuildStage({ charges: settled, technical })).toEqual({
			name: "technical",
			interview: { status: "completed", id: interviewId, reason },
		});
		// The screening interview's answer says nothing of this one.
		expect(rebuildStage({ charges: settled, technical, screeningEvaluated: true })).toEqual({
			name: "technical",
			interview: { status: "completed", id: interviewId, reason },
		});
	});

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
			interview: { reminderCount: 2, followUpCount: 1, lookAt: now },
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
		const screening = {
			status: "completed",
			id: interviewId,
			endReason: "covered",
			video: VIDEO,
		} as const;

		expect(rebuildStage({ charges: [ANALYZED], screening, submission: SUBMITTED })).toEqual({
			name: "assessment",
			assessment: { status: "pulling" },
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
				reminderCount: 0,
				due: false,
				dormant: false,
			},
		});
		expect(rebuildStage(held, ASSIGNED_AT + 2.5 * REMINDER_INTERVAL_MS)).toMatchObject({
			assessment: { reminderCount: 2 },
		});
		expect(rebuildStage(held, ASSIGNED_AT + 10 * REMINDER_INTERVAL_MS)).toMatchObject({
			assessment: { reminderCount: MAX_REMINDERS },
		});
	});

	it("reminds to submit from the opening", () => {
		const held = { charges: [ANALYZED], submission: makeSubmission({ openedAt: OPENED_AT }) };

		expect(rebuildStage(held, OPENED_AT + REMINDER_INTERVAL_MS)).toMatchObject({
			assessment: { type: "submit", since: OPENED_AT, reminderCount: 1 },
		});
	});

	it("reads a dormant assessment as out of reminders", () => {
		const held = { charges: [ANALYZED], submission: makeSubmission({ dormantAt: 3_000 }) };

		expect(rebuildStage(held)).toMatchObject({
			assessment: { dormant: true, reminderCount: MAX_REMINDERS, due: false },
		});
	});

	it("reads a submitted assessment by its evaluation and its charge", () => {
		const submission = SUBMITTED;
		const pending = [ANALYZED, makeCharge("assessment", "pending")];

		expect(rebuildStage({ charges: [ANALYZED], submission })).toMatchObject({
			assessment: { status: "pulling" },
		});
		expect(rebuildStage({ charges: pending, submission })).toMatchObject({
			assessment: { status: "evaluating", chargeId },
		});
		expect(rebuildStage({ charges: pending, submission, assessmentEvaluated: true })).toMatchObject(
			{
				assessment: { status: "evaluating", chargeId },
			},
		);
		expect(
			rebuildStage({
				charges: [ANALYZED, makeCharge("assessment", "settled")],
				submission,
				assessmentEvaluated: true,
			}),
		).toMatchObject({ assessment: { status: "evaluated" } });
		// Nothing could be read of it: evaluated, its charge cancelled.
		expect(
			rebuildStage({
				charges: [ANALYZED, makeCharge("assessment", "cancelled")],
				submission,
				assessmentEvaluated: true,
			}),
		).toMatchObject({ assessment: { status: "evaluated" } });
	});
});
