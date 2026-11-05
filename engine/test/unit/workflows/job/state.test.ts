import {
	type ApplicationId,
	ApplicationIdSchema,
	JobIdSchema,
	newApplicationId,
} from "@xhire/common";
import { describe, expect, it } from "vitest";

import { JobRunStateSchema, JobState, SIGNAL_BATCH } from "@/workflows/job/state";

const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const first = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const second = ApplicationIdSchema.parse("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

/** Where an application waits for the job to advance it. */
const ANALYZED = { name: "analysis", sub: "analyzed" } as const;

/** A state with these applications still to signal. */
function buildState(unsignalled: ApplicationId[]): JobState {
	return JobState.from({ jobId, unsignalled, phases: {} });
}

describe("JobRunStateSchema", () => {
	it("reads what a run hands on", () => {
		const data = buildState([first]).toObject();

		expect(JobRunStateSchema.parse(data)).toEqual(data);
	});

	it("refuses another shape, nothing at all, and anything extra", () => {
		expect(JobRunStateSchema.safeParse({ jobId, applicants: 3 }).success).toBe(false);
		expect(JobRunStateSchema.safeParse(undefined).success).toBe(false);
		expect(JobRunStateSchema.safeParse({ jobId, unsignalled: [] }).success).toBe(false);
		expect(
			JobRunStateSchema.safeParse({ jobId, unsignalled: [], phases: {}, extra: 1 }).success,
		).toBe(false);
	});

	it("takes any phase an application can be in, and only those", () => {
		const read = (phase: unknown) =>
			JobRunStateSchema.safeParse({ jobId, unsignalled: [], phases: { [first]: phase } }).success;

		expect(read({ name: "analysis", sub: "reading" })).toBe(true);
		expect(read({ name: "screening", sub: "evaluating" })).toBe(true);
		expect(read({ name: "screening", sub: "evaluated" })).toBe(true);
		expect(read({ name: "screening", sub: "abandoned" })).toBe(true);
		expect(read({ name: "screening", sub: "dormant" })).toBe(true);
		expect(read({ name: "technical", sub: "settling" })).toBe(true);
		expect(read({ name: "assessment", sub: "dormant" })).toBe(true);
		expect(read({ name: "screening", sub: "settling" })).toBe(false);
		expect(read({ name: "technical", sub: "evaluating" })).toBe(false);
		expect(read({ name: "technical", sub: "abandoned" })).toBe(false);
		expect(read({ name: "assessment", sub: "expired" })).toBe(false);
		expect(read({ name: "analysis", sub: "invited" })).toBe(false);
		expect(read("screening")).toBe(false);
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

	it("has an application being read from the moment its candidate applies", () => {
		const state = buildState([]);

		state.apply("applied", { applicationId: first });

		expect(state.toObject().phases).toEqual({ [first]: { name: "analysis", sub: "reading" } });
	});

	it("keeps where an application stands when its candidate's apply is repeated", () => {
		const state = buildState([]);
		const phase = { name: "screening", sub: "invited" } as const;

		state.apply("applied", { applicationId: first });
		state.apply("phase-reached", { applicationId: first, phase });
		state.apply("applied", { applicationId: first });

		expect(state.toObject().phases).toEqual({ [first]: phase });
	});

	it("tells a completed interview from a dormant one, by application", () => {
		const state = buildState([]);
		const completed = { name: "screening", sub: "completed" } as const;
		const dormant = { name: "screening", sub: "dormant" } as const;

		state.apply("phase-reached", { applicationId: first, phase: completed });
		state.apply("phase-reached", { applicationId: second, phase: dormant });

		expect(state.toObject().phases).toEqual({ [first]: completed, [second]: dormant });
	});

	it("keeps the last phase heard, so a rewind moves an application back", () => {
		const state = buildState([]);
		const invited = { name: "screening", sub: "invited" } as const;

		state.apply("phase-reached", { applicationId: first, phase: invited });
		state.apply("phase-reached", {
			applicationId: first,
			phase: { name: "assessment", sub: "evaluated" },
		});
		state.apply("phase-reached", { applicationId: first, phase: invited });

		expect(state.toObject().phases).toEqual({ [first]: invited });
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
		const ids = Array.from({ length: SIGNAL_BATCH + 1 }, () => newApplicationId());

		expect(buildState(ids).readApplicationsToSignal()).toEqual(ids.slice(0, SIGNAL_BATCH));
	});

	it("advances an application waiting for it once, until it reports that it waits again", () => {
		const state = buildState([]);
		const report = { applicationId: first, phase: ANALYZED };

		expect(state.determinePhase()).toEqual({ name: "intake", sub: "waiting" });

		state.apply("phase-reached", report);
		expect(state.determinePhase()).toEqual({ name: "selection", sub: "advancing" });
		expect(state.readAdvances().map(({ applicationId }) => applicationId)).toEqual([first]);

		state.record("applications-advanced", { advances: state.readAdvances() });
		expect(state.determinePhase()).toEqual({ name: "intake", sub: "waiting" });
		expect(state.toObject().phases[first]).toEqual({ name: "screening", sub: "inviting" });

		state.apply("phase-reached", report);
		expect(state.determinePhase()).toEqual({ name: "selection", sub: "advancing" });
	});

	it("starts its applications before it advances any", () => {
		const state = buildState([second]);

		state.apply("phase-reached", { applicationId: first, phase: ANALYZED });

		expect(state.determinePhase()).toEqual({ name: "intake", sub: "signalling" });
	});

	it("advances at most a batch at a time, the oldest first", () => {
		const ids = Array.from({ length: SIGNAL_BATCH + 1 }, () => newApplicationId());
		const state = buildState([]);

		for (const applicationId of ids)
			state.apply("phase-reached", { applicationId, phase: ANALYZED });

		expect(state.readAdvances().map(({ applicationId }) => applicationId)).toEqual(
			ids.slice(0, SIGNAL_BATCH),
		);
	});

	it("has one evaluated on the screening call moving on to the assessment", () => {
		const state = buildState([]);
		const phase = { name: "screening", sub: "evaluated" } as const;

		state.apply("phase-reached", { applicationId: first, phase });
		state.record("applications-advanced", { advances: state.readAdvances() });

		expect(state.toObject().phases[first]).toEqual({ name: "assessment", sub: "inviting" });
		expect(state.determinePhase()).toEqual({ name: "intake", sub: "waiting" });
	});

	it.each(["abandoned", "completed"] as const)(
		"leaves one whose screening call rests at %s where they are",
		(sub) => {
			const state = buildState([]);
			const phase = { name: "screening", sub } as const;

			state.apply("phase-reached", { applicationId: first, phase });

			expect(state.readAdvances()).toEqual([]);
			expect(state.determinePhase()).toEqual({ name: "intake", sub: "waiting" });
			expect(state.toObject().phases[first]).toEqual(phase);
		},
	);
});
