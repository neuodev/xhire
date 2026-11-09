import { ApplicationIdSchema, JobIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { isIdle } from "@/workflows/job/phase";
import { type JobRunState, JobState } from "@/workflows/job/state";

const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** The phase of a state with nothing in it unless a test says so. */
function determinePhaseOf(overrides: Partial<JobRunState>) {
	return JobState.from({
		jobId,
		pendingSignals: [],
		queue: [],
		toSignal: [],
		phaseByApplication: {},
		versionByApplication: {},
		advances: [],
		due: false,
		wakeAt: null,
		...overrides,
	}).determinePhase();
}

describe("JobState.determinePhase", () => {
	it("reads applications still to signal as releasing, with work to do", () => {
		const phase = determinePhaseOf({ toSignal: [applicationId] });

		expect(phase).toEqual({ name: "selection", sub: "releasing" });
		expect(isIdle(phase)).toBe(false);
	});

	it("reads a round that is due as deciding, with work to do", () => {
		const phase = determinePhaseOf({ due: true });

		expect(phase).toEqual({ name: "selection", sub: "deciding" });
		expect(isIdle(phase)).toBe(false);
	});

	it("reads nothing left to do as waiting, with a queue or not", () => {
		const phase = determinePhaseOf({ queue: [applicationId] });

		expect(phase).toEqual({ name: "idle", sub: "waiting" });
		expect(isIdle(phase)).toBe(true);
	});
});
