import { ApplicationIdSchema, JobIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { isIdle, isSamePhase } from "@/workflows/job/phase";
import { JobState } from "@/workflows/job/state";

const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

describe("JobState.determinePhase", () => {
	it("reads applications still to signal as signalling, with work to do", () => {
		const phase = JobState.from({
			jobId,
			unsignalled: [applicationId],
			phases: {},
		}).determinePhase();

		expect(phase).toEqual({ name: "intake", sub: "signalling" });
		expect(isIdle(phase)).toBe(false);
	});

	it("reads none left to signal as waiting, with nothing to do", () => {
		const phase = JobState.from({ jobId, unsignalled: [], phases: {} }).determinePhase();

		expect(phase).toEqual({ name: "intake", sub: "waiting" });
		expect(isIdle(phase)).toBe(true);
	});
});

describe("isSamePhase", () => {
	it("goes by the name and the sub-phase, never the object", () => {
		const waiting = { name: "intake", sub: "waiting" } as const;

		expect(isSamePhase(waiting, { name: "intake", sub: "waiting" })).toBe(true);
		expect(isSamePhase(waiting, { name: "intake", sub: "signalling" })).toBe(false);
	});
});
