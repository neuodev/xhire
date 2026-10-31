import { describe, expect, it } from "vitest";

import {
	APPLICATION_SIGNAL,
	APPLICATION_WORKFLOW,
	ApplicationArgsSchema,
	ApplicationEventSchema,
	applicationWorkflowId,
} from "@/application";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";

describe("the application workflow", () => {
	it("runs once per application, under an id made from it", () => {
		expect(APPLICATION_WORKFLOW).toBe("application");
		expect(applicationWorkflowId(applicationId)).toBe(`application-${applicationId}`);
	});

	it("starts with the application's id, and nothing else", () => {
		expect(ApplicationArgsSchema.parse({ applicationId })).toEqual({ applicationId });
		expect(ApplicationArgsSchema.safeParse({ applicationId: "1" }).success).toBe(false);
		expect(ApplicationArgsSchema.safeParse({ applicationId, extra: 1 }).success).toBe(false);
	});

	it("takes a reset to candidate analysis, the screening interview or the assessment, and to no other stage", () => {
		const toAnalysis = { kind: "reset", to: "candidate-analysis" };
		const toInterview = { kind: "reset", to: "screening-interview" };
		const toAssessment = { kind: "reset", to: "assessment" };

		expect(ApplicationEventSchema.parse(toAnalysis)).toEqual(toAnalysis);
		expect(ApplicationEventSchema.parse(toInterview)).toEqual(toInterview);
		expect(ApplicationEventSchema.parse(toAssessment)).toEqual(toAssessment);
		expect(ApplicationEventSchema.safeParse({ kind: "reset", to: "interview" }).success).toBe(
			false,
		);
		expect(
			ApplicationEventSchema.safeParse({ kind: "reset", to: "technical-interview" }).success,
		).toBe(false);
	});

	it("takes every event on one signal, and only the kinds it knows", () => {
		expect(APPLICATION_SIGNAL).toBe("application-event");
		expect(ApplicationEventSchema.parse({ kind: "applied" })).toEqual({ kind: "applied" });
		expect(ApplicationEventSchema.safeParse({ kind: "hired" }).success).toBe(false);
	});

	it("takes the end of an interview with its id and the agent's reason", () => {
		const ended = {
			kind: "interview-ended",
			interviewId: "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c",
			reason: "covered",
		};

		expect(ApplicationEventSchema.parse(ended)).toEqual(ended);
		expect(ApplicationEventSchema.safeParse({ ...ended, reason: "bored" }).success).toBe(false);
		expect(ApplicationEventSchema.safeParse({ ...ended, interviewId: "1" }).success).toBe(false);
	});

	it("takes a reopened interview with its id, its charge and when its invitation runs out", () => {
		const reopened = {
			kind: "interview-reopened",
			interviewId: "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c",
			chargeId: "3d2c1b0a-9f8e-4d7c-b6a5-4f3e2d1c0b9a",
			expiresAt: 1_700_000_000_000,
		};

		expect(ApplicationEventSchema.parse(reopened)).toEqual(reopened);
		expect(ApplicationEventSchema.safeParse({ ...reopened, chargeId: "1" }).success).toBe(false);
		expect(ApplicationEventSchema.safeParse({ ...reopened, expiresAt: 1.5 }).success).toBe(false);
		const { interviewId: _, ...unnamed } = reopened;
		expect(ApplicationEventSchema.safeParse(unnamed).success).toBe(false);
	});

	it("takes the assessment's events, opened with when it was", () => {
		for (const kind of ["assessment-assigned", "assessment-submitted"])
			expect(ApplicationEventSchema.parse({ kind })).toEqual({ kind });
		const opened = { kind: "assessment-opened", openedAt: 1_700_000_000_000 };

		expect(ApplicationEventSchema.parse(opened)).toEqual(opened);
		expect(ApplicationEventSchema.safeParse({ kind: "assessment-opened" }).success).toBe(false);
		expect(ApplicationEventSchema.safeParse({ ...opened, openedAt: 1.5 }).success).toBe(false);
	});
});
