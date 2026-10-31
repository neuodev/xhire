import { describe, expect, it } from "vitest";

import {
	APPLICATION_SIGNAL_NAMES,
	APPLICATION_SIGNALS,
	APPLICATION_WORKFLOW,
	ApplicationArgsSchema,
	applicationWorkflowId,
	isApplicationSignal,
} from "@/application";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";

const interviewId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";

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

	it("has a signal for each event, named for it, and knows no other", () => {
		expect(APPLICATION_SIGNAL_NAMES).toEqual([
			"applied",
			"interview-ended",
			"reset",
			"interview-reopened",
			"assessment-assigned",
			"assessment-opened",
			"assessment-submitted",
		]);
		expect(isApplicationSignal("reset")).toBe(true);
		expect(isApplicationSignal("hired")).toBe(false);
		expect(isApplicationSignal("toString")).toBe(false);
	});

	it("carries nothing on a signal whose name says it all, and refuses anything more", () => {
		for (const signal of ["applied", "assessment-assigned", "assessment-submitted"] as const) {
			expect(APPLICATION_SIGNALS[signal].parse({})).toEqual({});
			expect(APPLICATION_SIGNALS[signal].safeParse({ kind: signal }).success).toBe(false);
		}
	});

	it("takes a reset to candidate analysis, the screening interview or the assessment, and to no other stage", () => {
		for (const to of ["candidate-analysis", "screening-interview", "assessment"])
			expect(APPLICATION_SIGNALS.reset.parse({ to })).toEqual({ to });
		expect(APPLICATION_SIGNALS.reset.safeParse({ to: "interview" }).success).toBe(false);
		expect(APPLICATION_SIGNALS.reset.safeParse({ to: "technical-interview" }).success).toBe(false);
	});

	it("takes the end of an interview with its id and the agent's reason", () => {
		const ended = { interviewId, reason: "covered" };

		expect(APPLICATION_SIGNALS["interview-ended"].parse(ended)).toEqual(ended);
		const schema = APPLICATION_SIGNALS["interview-ended"];
		expect(schema.safeParse({ ...ended, reason: "bored" }).success).toBe(false);
		expect(schema.safeParse({ ...ended, interviewId: "1" }).success).toBe(false);
		expect(schema.safeParse({ ...ended, kind: "interview-ended" }).success).toBe(false);
	});

	it("takes a reopened interview with its id, its charge and when its invitation runs out", () => {
		const reopened = {
			interviewId,
			chargeId: "3d2c1b0a-9f8e-4d7c-b6a5-4f3e2d1c0b9a",
			expiresAt: 1_700_000_000_000,
		};
		const schema = APPLICATION_SIGNALS["interview-reopened"];

		expect(schema.parse(reopened)).toEqual(reopened);
		expect(schema.safeParse({ ...reopened, chargeId: "1" }).success).toBe(false);
		expect(schema.safeParse({ ...reopened, expiresAt: 1.5 }).success).toBe(false);
		const { interviewId: _, ...unnamed } = reopened;
		expect(schema.safeParse(unnamed).success).toBe(false);
	});

	it("takes the assessment opened with when it was", () => {
		const opened = { openedAt: 1_700_000_000_000 };
		const schema = APPLICATION_SIGNALS["assessment-opened"];

		expect(schema.parse(opened)).toEqual(opened);
		expect(schema.safeParse({}).success).toBe(false);
		expect(schema.safeParse({ openedAt: 1.5 }).success).toBe(false);
	});
});
