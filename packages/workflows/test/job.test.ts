import { describe, expect, it } from "vitest";

import { JOB_SIGNAL_NAMES, JOB_SIGNALS, JOB_WORKFLOW, JobArgsSchema, jobWorkflowId } from "@/job";

const jobId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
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
	});
});
