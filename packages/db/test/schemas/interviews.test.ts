import { ApplicationIdSchema, InterviewIdSchema, SectionIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	determineScreeningRest,
	type Interview,
	InterviewEvaluationSchema,
	InterviewQuestionSchema,
	type InterviewReport,
	InterviewReportSchema,
	InterviewSchema,
	interviewStanding,
} from "@/schemas/interviews";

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
		openedAt: null,
		joinedAt: null,
		rejoinedAt: null,
		startedAt: null,
		leftAt: null,
		endedAt: null,
		endReason: null,
		...overrides,
	};
}

describe("InterviewSchema", () => {
	it.each<[string, Interview]>([
		["an invited one", interview()],
		["a dormant one", interview({ status: "dormant", endedAt: OCT_25 })],
		["a completed one", interview({ status: "completed", endedAt: OCT_25, endReason: "covered" })],
	])("takes %s", (_, given) => {
		expect(InterviewSchema.parse(given)).toEqual(given);
	});

	it.each<[string, Partial<Interview>, string]>([
		["expiring before its invitation", { expiresAt: OCT_20 }, "expires after"],
		["invited, with an end", { endedAt: OCT_25 }, "has an end"],
		["dormant, with no end", { status: "dormant" }, "has an end"],
		["completed, with no reason", { status: "completed", endedAt: OCT_25 }, "end reason"],
		["invited, with a reason", { endReason: "covered" }, "end reason"],
	])("refuses one %s", (_, overrides, message) => {
		expect(() => InterviewSchema.parse(interview(overrides))).toThrow(message);
	});
});

describe("InterviewQuestionSchema", () => {
	/** A question, pending, as `overrides` change it. */
	const question = (overrides: object) => ({
		id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
		sectionId: SectionIdSchema.parse("2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e"),
		position: 0,
		question: "Why?",
		priority: "must",
		minutes: 3,
		followUps: [],
		listenFor: [],
		code: null,
		truth: null,
		recap: null,
		heard: null,
		status: "pending",
		startedAt: null,
		endedAt: null,
		...overrides,
	});

	it.each([
		["pending", {}],
		["in progress", { status: "in-progress", startedAt: 1 }],
		["done", { status: "done", startedAt: 1, endedAt: 2 }],
		["skipped, once asked", { status: "skipped", startedAt: 1, endedAt: 2 }],
		["skipped, never asked", { status: "skipped", endedAt: 2 }],
	])("takes one %s", (_, overrides) => {
		expect(InterviewQuestionSchema.safeParse(question(overrides)).success).toBe(true);
	});

	it.each([
		["pending, started", { startedAt: 1 }, "pending"],
		["pending, ended", { endedAt: 1 }, "pending"],
		["in progress, never started", { status: "in-progress" }, "has started"],
		["done, never started", { status: "done", endedAt: 2 }, "has started"],
		["done, never ended", { status: "done", startedAt: 1 }, "has ended"],
		["skipped, never ended", { status: "skipped" }, "has ended"],
		["in progress, ended", { status: "in-progress", startedAt: 1, endedAt: 2 }, "has ended"],
	])("refuses one %s", (_, overrides, message) => {
		expect(() => InterviewQuestionSchema.parse(question(overrides))).toThrow(message);
	});
});

describe("interviewStanding", () => {
	it.each<[string, Interview | null, number, string]>([
		["no interview: not invited", null, OCT_20, "not-invited"],
		["invited, before it expires: open", interview(), OCT_20, "open"],
		[
			"invited, once it expires, before the engine marks it: dormant",
			interview(),
			OCT_25,
			"dormant",
		],
		["dormant", interview({ status: "dormant", endedAt: OCT_25 }), OCT_20, "dormant"],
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

describe("determineScreeningRest", () => {
	it.each([
		[true, "covered", "evaluated"],
		[true, "out-of-time", "evaluated"],
		[true, "candidate-left", "abandoned"],
		[true, "candidate-asked", "abandoned"],
		[false, "covered", "completed"],
		[false, "out-of-time", "completed"],
		[false, "candidate-left", "completed"],
		[false, "candidate-asked", "completed"],
	] as const)("evaluated %s, ended %s: rests at %s", (evaluated, reason, rest) => {
		expect(determineScreeningRest({ evaluated, reason })).toBe(rest);
	});
});

/** A report Clef answered: one question, two must questions done of three, one call read. */
const REPORT: InterviewReport = {
	skipped: null,
	summary: {
		reason: "covered",
		must: { done: 2, total: 3 },
		talkedMs: 540_000,
		transcripts: { read: 1, lost: 0 },
	},
	answers: { "technical-depth": { deep: 0.8, working: 0.2 } },
	prompt: "prompts/0b6f/interviews/7c1e/evaluation.txt",
};

describe("InterviewReportSchema", () => {
	it("takes one Clef answered, and one with nothing to judge", () => {
		const skipped: InterviewReport = {
			...REPORT,
			skipped: "no-transcript",
			answers: {},
			prompt: null,
		};

		expect(InterviewReportSchema.parse(REPORT)).toEqual(REPORT);
		expect(InterviewReportSchema.parse(skipped)).toEqual(skipped);
	});

	it.each<[string, object]>([
		["another reason to skip", { skipped: "unreadable" }],
		["a reason it cannot have ended for", { summary: { ...REPORT.summary, reason: "lost" } }],
		["a negative time talked", { summary: { ...REPORT.summary, talkedMs: -1 } }],
		[
			"a part of a must question",
			{ summary: { ...REPORT.summary, must: { done: 0.5, total: 3 } } },
		],
		["an answer that is no probability", { answers: { experience: { vague: "most" } } }],
		["anything extra", { verdict: "A strong call." }],
	])("refuses %s", (_, overrides) => {
		expect(InterviewReportSchema.safeParse({ ...REPORT, ...overrides }).success).toBe(false);
	});
});

describe("InterviewEvaluationSchema", () => {
	/** An evaluation of the interview above, as `overrides` change it. */
	const evaluation = (overrides: object) => ({
		interviewId: "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c",
		applicationId: "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90",
		version: 1,
		report: REPORT,
		createdAt: OCT_25,
		...overrides,
	});

	it("takes one that names its interview and its application", () => {
		expect(InterviewEvaluationSchema.safeParse(evaluation({})).success).toBe(true);
	});

	it.each<[string, object]>([
		["an interview id no uuid", { interviewId: "nope" }],
		["a version below 1", { version: 0 }],
		["no report", { report: null }],
	])("refuses %s", (_, overrides) => {
		expect(InterviewEvaluationSchema.safeParse(evaluation(overrides)).success).toBe(false);
	});
});
