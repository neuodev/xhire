import { asJobId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { JOB_SIGNAL_NAMES, JOB_SIGNALS, JOB_WORKFLOW, JobArgsSchema, jobWorkflowId } from "@/job";

const jobId = asJobId("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";

describe("the job workflow's contract", () => {
	it("names one run per job", () => {
		expect(JOB_WORKFLOW).toBe("job");
		expect(jobWorkflowId(jobId)).toBe(`job-${jobId}`);
	});

	it("starts a run with the job's id, and nothing else", () => {
		expect(JobArgsSchema.parse({ jobId })).toEqual({ jobId });
		expect(JobArgsSchema.safeParse({ jobId: "1" }).success).toBe(false);
		expect(JobArgsSchema.safeParse({ jobId, extra: 1 }).success).toBe(false);
	});

	it("has a signal for each event, and a schema for each signal", () => {
		expect(JOB_SIGNAL_NAMES).toEqual(Object.keys(JOB_SIGNALS));
	});

	it("takes an application with its id, and resume with nothing", () => {
		expect(JOB_SIGNALS.applied.parse({ applicationId })).toEqual({ applicationId });
		expect(JOB_SIGNALS.applied.safeParse({ applicationId: "1" }).success).toBe(false);
		expect(JOB_SIGNALS.applied.safeParse({}).success).toBe(false);
		expect(JOB_SIGNALS.resume.parse({})).toEqual({});
		expect(JOB_SIGNALS.resume.safeParse({ applicationId }).success).toBe(false);
		expect(JOB_SIGNALS["credit-added"].parse({})).toEqual({});
		expect(JOB_SIGNALS["credit-added"].safeParse({ applicationId }).success).toBe(false);
	});

	it("takes a move by hand with its application, and nothing else", () => {
		const schema = JOB_SIGNALS["advance-requested"];

		expect(schema.parse({ applicationId })).toEqual({ applicationId });
		expect(schema.safeParse({}).success).toBe(false);
		expect(schema.safeParse({ applicationId: "1" }).success).toBe(false);
		expect(schema.safeParse({ applicationId, from: "analysis" }).success).toBe(false);
	});

	it("takes a deleted application with its id, and nothing else", () => {
		const schema = JOB_SIGNALS["application-deleted"];

		expect(schema.parse({ applicationId })).toEqual({ applicationId });
		expect(schema.safeParse({}).success).toBe(false);
		expect(schema.safeParse({ applicationId: "1" }).success).toBe(false);
		expect(schema.safeParse({ applicationId, reason: "test" }).success).toBe(false);
	});

	it("takes an idle phase with its application, and only a phase that can be rested in", () => {
		const schema = JOB_SIGNALS["phase-reached"];
		const phase = { name: "screening", sub: "dormant" };
		const version = 1;

		expect(schema.parse({ applicationId, phase, version })).toEqual({
			applicationId,
			phase,
			version,
		});
		expect(schema.safeParse({ phase, version }).success).toBe(false);
		for (const other of [
			{ name: "screening", sub: "inviting" },
			{ name: "assessment", sub: "expired" },
			{ name: "analysis", sub: "reading" },
		])
			expect(schema.safeParse({ applicationId, phase: other, version }).success).toBe(false);
	});

	it("needs a report's version, from the first report on", () => {
		const schema = JOB_SIGNALS["phase-reached"];
		const phase = { name: "screening", sub: "dormant" };

		expect(schema.safeParse({ applicationId, phase }).success).toBe(false);
		expect(schema.safeParse({ applicationId, phase, version: 0 }).success).toBe(false);
	});
});
