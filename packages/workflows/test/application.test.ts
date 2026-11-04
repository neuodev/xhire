import { ApplicationIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	APPLICATION_SIGNAL_NAMES,
	APPLICATION_SIGNALS,
	APPLICATION_WORKFLOW,
	ApplicationArgsSchema,
	applicationWorkflowId,
	isApplicationSignal,
} from "@/application";

const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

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
			"advance",
			"interview-ended",
			"resume",
			"assessment-opened",
			"assessment-submitted",
		]);
		expect(isApplicationSignal("resume")).toBe(true);
		expect(isApplicationSignal("reset")).toBe(false);
		expect(isApplicationSignal("hired")).toBe(false);
		expect(isApplicationSignal("toString")).toBe(false);
	});

	it("carries nothing on a signal whose name says it all, and refuses anything more", () => {
		for (const signal of ["applied", "resume", "assessment-submitted"] as const) {
			expect(APPLICATION_SIGNALS[signal].parse({})).toEqual({});
			expect(APPLICATION_SIGNALS[signal].safeParse({ kind: signal }).success).toBe(false);
		}
	});

	it("takes an advance with the idle phase it moves the candidate on from, and only that", () => {
		const schema = APPLICATION_SIGNALS.advance;
		const advance = { from: { name: "screening", sub: "completed" } };

		expect(schema.parse(advance)).toEqual(advance);
		expect(schema.safeParse({}).success).toBe(false);
		expect(schema.safeParse({ from: { name: "screening", sub: "inviting" } }).success).toBe(false);
		expect(schema.safeParse({ ...advance, extra: 1 }).success).toBe(false);
	});

	it("takes the end of an interview with its id and the agent's reason", () => {
		const ended = { interviewId, reason: "covered" };

		expect(APPLICATION_SIGNALS["interview-ended"].parse(ended)).toEqual(ended);
		const schema = APPLICATION_SIGNALS["interview-ended"];
		expect(schema.safeParse({ ...ended, reason: "bored" }).success).toBe(false);
		expect(schema.safeParse({ ...ended, interviewId: "1" }).success).toBe(false);
		expect(schema.safeParse({ ...ended, kind: "interview-ended" }).success).toBe(false);
	});

	it("takes the assessment opened with when it was", () => {
		const opened = { openedAt: 1_700_000_000_000 };
		const schema = APPLICATION_SIGNALS["assessment-opened"];

		expect(schema.parse(opened)).toEqual(opened);
		expect(schema.safeParse({}).success).toBe(false);
		expect(schema.safeParse({ openedAt: 1.5 }).success).toBe(false);
	});
});
