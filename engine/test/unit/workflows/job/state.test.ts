import { describe, expect, it } from "vitest";

import { JobRunStateSchema, JobState, SIGNAL_BATCH } from "@/workflows/job/state";

const jobId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const first = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const second = "3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b";

/** A state with these applications still to signal. */
function buildState(unsignalled: string[]): JobState {
	return JobState.from({ jobId, unsignalled });
}

describe("JobRunStateSchema", () => {
	it("reads what a run hands on", () => {
		const data = buildState([first]).toObject();

		expect(JobRunStateSchema.parse(data)).toEqual(data);
	});

	it("refuses another shape, nothing at all, and anything extra", () => {
		expect(JobRunStateSchema.safeParse({ jobId, applicants: 3 }).success).toBe(false);
		expect(JobRunStateSchema.safeParse(undefined).success).toBe(false);
		expect(JobRunStateSchema.safeParse({ jobId, unsignalled: [], extra: 1 }).success).toBe(false);
	});
});

describe("JobState", () => {
	it("adds an application once, however often it is sent", () => {
		const state = buildState([]);

		state.apply("applied", { applicationId: first });
		state.apply("applied", { applicationId: second });
		state.apply("applied", { applicationId: first });

		expect(state.toObject().unsignalled).toEqual([first, second]);
	});

	it("changes nothing on resume", () => {
		const state = buildState([first]);

		state.apply("resume", {});

		expect(state.toObject().unsignalled).toEqual([first]);
	});

	it("takes signalled applications off the list, keeping one added while they were sent", () => {
		const state = buildState([first]);

		state.apply("applied", { applicationId: second });
		state.record("applications-signalled", { applicationIds: [first] });

		expect(state.toObject().unsignalled).toEqual([second]);
	});

	it("gives at most a batch at a time, the oldest first", () => {
		const ids = Array.from({ length: SIGNAL_BATCH + 1 }, () => crypto.randomUUID());

		expect(buildState(ids).readApplicationsToSignal()).toEqual(ids.slice(0, SIGNAL_BATCH));
	});
});
