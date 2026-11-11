import { ApplicationIdSchema, JobIdSchema, newApplicationId } from "@xhire/common";
import { ApplicationIdlePhaseSchema, ApplicationPhaseSchema } from "@xhire/workflows";
import { describe, expect, it } from "vitest";

import { type JobRunState, JobRunStateSchema, JobState, SIGNAL_BATCH } from "@/workflows/job/state";

const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const first = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const second = ApplicationIdSchema.parse("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

/** Where an application waits for the job to advance it. */
const ANALYZED = { name: "analysis", sub: "analyzed" } as const;

/** What advancing one analyzed does. */
const TO_SCREENING = { name: "screening", sub: "inviting" } as const;

/** A state with nothing in it unless a test says so. */
function buildState(overrides: Partial<JobRunState> = {}): JobState {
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
	});
}

/** An advance of this application from analyzed. */
function advanceOf(applicationId: typeof first) {
	return { applicationId, from: ANALYZED, to: TO_SCREENING };
}

describe("JobRunStateSchema", () => {
	it("reads what a run hands on", () => {
		const data = buildState({ queue: [first] }).toObject();

		expect(JobRunStateSchema.parse(data)).toEqual(data);
	});

	it("refuses another shape, nothing at all, and anything extra", () => {
		const data = buildState().toObject();

		expect(JobRunStateSchema.safeParse({ jobId, applicants: 3 }).success).toBe(false);
		expect(JobRunStateSchema.safeParse(undefined).success).toBe(false);
		expect(
			JobRunStateSchema.safeParse({ jobId, toSignal: [], phaseByApplication: {} }).success,
		).toBe(false);
		expect(JobRunStateSchema.safeParse({ ...data, extra: 1 }).success).toBe(false);
	});

	it("takes any phase an application can be in, and only those", () => {
		const read = (phase: unknown) =>
			JobRunStateSchema.safeParse({
				...buildState().toObject(),
				phaseByApplication: { [first]: phase },
			}).success;

		expect(read({ name: "analysis", sub: "reading" })).toBe(true);
		expect(read({ name: "analysis", sub: "unread" })).toBe(true);
		expect(read({ name: "screening", sub: "evaluating" })).toBe(true);
		expect(read({ name: "screening", sub: "summarizing" })).toBe(true);
		expect(read({ name: "screening", sub: "rendering" })).toBe(true);
		expect(read({ name: "screening", sub: "abandoned" })).toBe(true);
		expect(read({ name: "technical", sub: "evaluating" })).toBe(true);
		expect(read({ name: "technical", sub: "rendering" })).toBe(true);
		expect(read({ name: "assessment", sub: "dormant" })).toBe(true);
		expect(read({ name: "screening", sub: "settling" })).toBe(false);
		expect(read({ name: "assessment", sub: "expired" })).toBe(false);
		expect(read({ name: "analysis", sub: "invited" })).toBe(false);
		expect(read("screening")).toBe(false);
	});
});

describe("JobState signals", () => {
	it("queues an application once, however often it is sent, and asks for a round", () => {
		const state = buildState();

		state.apply("applied", { applicationId: first });
		state.apply("applied", { applicationId: second });
		state.apply("applied", { applicationId: first });

		expect(state.toObject().queue).toEqual([first, second]);
		expect(state.toObject().toSignal).toEqual([]);
		expect(state.determinePhase()).toEqual({ name: "selection", sub: "deciding" });
	});

	it("keeps where an application stands when its candidate's apply is repeated", () => {
		const state = buildState();
		const phase = { name: "screening", sub: "invited" } as const;

		state.apply("applied", { applicationId: first });
		state.apply("phase-reached", { applicationId: first, phase, version: 1 });
		state.apply("applied", { applicationId: first });

		expect(state.toObject().phaseByApplication).toEqual({ [first]: phase });
		expect(state.toObject().queue).toEqual([]);
	});

	it("keeps the newest phase heard, so a rewind moves an application back", () => {
		const state = buildState();
		const invited = { name: "screening", sub: "invited" } as const;

		state.apply("phase-reached", { applicationId: first, phase: invited, version: 1 });
		state.apply("phase-reached", {
			applicationId: first,
			phase: { name: "assessment", sub: "evaluated" },
			version: 2,
		});
		state.apply("phase-reached", { applicationId: first, phase: invited, version: 3 });

		expect(state.toObject().phaseByApplication).toEqual({ [first]: invited });
		expect(state.toObject().versionByApplication).toEqual({ [first]: 3 });
	});

	it.each([2, 1])("ignores a report at version %d, no newer than the 2 it knows", (version) => {
		const state = buildState({
			phaseByApplication: { [first]: ANALYZED },
			versionByApplication: { [first]: 2 },
		});

		state.apply("phase-reached", {
			applicationId: first,
			phase: { name: "analysis", sub: "flagged" },
			version,
		});

		expect(state.toObject().phaseByApplication).toEqual({ [first]: ANALYZED });
		expect(state.toObject().versionByApplication).toEqual({ [first]: 2 });
		expect(state.toObject().due).toBe(false);
	});

	it("puts one refused a read at the front of the queue", () => {
		const state = buildState({ queue: [second] });

		state.apply("phase-reached", {
			applicationId: first,
			phase: { name: "analysis", sub: "unread" },
			version: 1,
		});

		expect(state.toObject().queue).toEqual([first, second]);
	});

	it("asks for a round when credit is added, and changes nothing on resume", () => {
		const state = buildState();

		state.apply("resume", {});
		expect(state.toObject().due).toBe(false);

		state.apply("credit-added", {});
		expect(state.toObject().due).toBe(true);
	});

	it.each([
		["analysis", "analyzed", "screening", "inviting"],
		["screening", "evaluated", "assessment", "inviting"],
		["screening", "abandoned", "assessment", "inviting"],
		["screening", "completed", "assessment", "inviting"],
		["screening", "dormant", "assessment", "inviting"],
		["screening", "uninvited", "assessment", "inviting"],
		["assessment", "submitted", "assessment", "holding"],
		["assessment", "evaluated", "technical", "inviting"],
	])("moves on by hand from %s, %s to %s, %s", (name, sub, toName, toSub) => {
		const from = ApplicationIdlePhaseSchema.parse({ name, sub });
		const to = ApplicationPhaseSchema.parse({ name: toName, sub: toSub });
		const state = buildState({ phaseByApplication: { [first]: from } });

		state.apply("advance-requested", { applicationId: first });

		expect(state.toObject().advances).toEqual([{ applicationId: first, from, to }]);
		expect(state.determinePhase()).toEqual({ name: "selection", sub: "advancing" });
	});

	it("queues a move by hand once, however often it is asked for", () => {
		const state = buildState({ phaseByApplication: { [first]: ANALYZED } });

		state.apply("advance-requested", { applicationId: first });
		state.apply("advance-requested", { applicationId: first });

		expect(state.toObject().advances).toEqual([advanceOf(first)]);
	});

	it("keeps the moves already queued for others when one is moved on by hand", () => {
		const state = buildState({
			phaseByApplication: { [first]: ANALYZED },
			advances: [advanceOf(second)],
		});

		state.apply("advance-requested", { applicationId: first });

		expect(state.toObject().advances).toEqual([advanceOf(second), advanceOf(first)]);
	});

	it("does not move on by hand one with nowhere to go, or one it does not know", () => {
		const state = buildState({
			phaseByApplication: { [first]: { name: "screening", sub: "invited" } },
		});

		state.apply("advance-requested", { applicationId: first });
		state.apply("advance-requested", { applicationId: second });

		expect(state.toObject().advances).toEqual([]);
	});

	it("does not ask for a round when one is moved on by hand", () => {
		const state = buildState({ phaseByApplication: { [first]: ANALYZED } });

		state.apply("advance-requested", { applicationId: first });

		expect(state.toObject().due).toBe(false);
	});

	it("releases by hand one still queued, ahead of the others, and only once", () => {
		const reading = { name: "analysis", sub: "reading" } as const;
		const state = buildState({
			queue: [first, second],
			phaseByApplication: { [first]: reading, [second]: reading },
		});

		state.apply("advance-requested", { applicationId: second });
		state.apply("advance-requested", { applicationId: second });

		expect(state.toObject()).toMatchObject({ queue: [first], toSignal: [second], advances: [] });
		expect(state.determinePhase()).toEqual({ name: "selection", sub: "releasing" });
	});

	it("forgets a deleted application everywhere, leaving the others, and asks for a round", () => {
		const state = buildState({
			queue: [first, second],
			toSignal: [first, second],
			phaseByApplication: { [first]: ANALYZED, [second]: ANALYZED },
			versionByApplication: { [first]: 1, [second]: 2 },
			advances: [advanceOf(first), advanceOf(second)],
		});

		state.apply("application-deleted", { applicationId: first });

		expect(state.toObject()).toMatchObject({
			queue: [second],
			toSignal: [second],
			phaseByApplication: { [second]: ANALYZED },
			versionByApplication: { [second]: 2 },
			advances: [advanceOf(second)],
			due: true,
		});
		expect(state.toObject().phaseByApplication[first]).toBeUndefined();
		expect(state.toObject().versionByApplication[first]).toBeUndefined();
	});

	it("only asks for a round when the application deleted was never known", () => {
		const state = buildState({ phaseByApplication: { [second]: ANALYZED } });

		state.apply("application-deleted", { applicationId: first });

		expect(state.toObject().phaseByApplication).toEqual({ [second]: ANALYZED });
		expect(state.toObject().due).toBe(true);
	});

	it("does not move on by hand one already told to move", () => {
		const state = buildState({ phaseByApplication: { [first]: ANALYZED } });

		state.apply("advance-requested", { applicationId: first });
		state.record("applications-advanced", { advances: [advanceOf(first)] });
		state.apply("advance-requested", { applicationId: first });

		expect(state.toObject().advances).toEqual([]);
		expect(state.toObject().phaseByApplication[first]).toEqual(TO_SCREENING);
	});
});

describe("JobState steps", () => {
	it("takes signalled applications off the list, keeping one added while they were sent", () => {
		const state = buildState({ toSignal: [first, second] });

		state.record("applications-signalled", { applicationIds: [first] });

		expect(state.toObject().toSignal).toEqual([second]);
	});

	it("gives at most a batch at a time, the oldest first", () => {
		const toSignal = Array.from({ length: SIGNAL_BATCH + 1 }, () => newApplicationId());

		expect(buildState({ toSignal }).readApplicationsToSignal()).toEqual(
			toSignal.slice(0, SIGNAL_BATCH),
		);
	});

	it("advances at most a batch at a time, the oldest first", () => {
		const advances = Array.from({ length: SIGNAL_BATCH + 1 }, () => advanceOf(newApplicationId()));

		expect(buildState({ advances }).readAdvances()).toEqual(advances.slice(0, SIGNAL_BATCH));
	});

	it("releases the oldest of the queue and carries out the round", () => {
		const state = buildState({ queue: [first, second] });

		state.record("round-decided", { releaseCount: 1, advances: [], wakeAt: 5 });

		expect(state.toObject().toSignal).toEqual([first]);
		expect(state.toObject().queue).toEqual([second]);
		expect(state.wakeAt).toBe(5);
	});

	it("advances who the round chose, and marks them moved once told", () => {
		const state = buildState({ phaseByApplication: { [first]: ANALYZED } });
		const advances = [advanceOf(first)];

		state.record("round-decided", { releaseCount: 0, advances, wakeAt: null });
		expect(state.determinePhase()).toEqual({ name: "selection", sub: "advancing" });

		state.record("applications-advanced", { advances });
		expect(state.toObject().phaseByApplication[first]).toEqual(TO_SCREENING);
		expect(state.determinePhase()).toEqual({ name: "idle", sub: "waiting" });
	});

	it("drops a move still to be sent when its application reports, keeping the others", () => {
		const state = buildState({ phaseByApplication: { [first]: ANALYZED, [second]: ANALYZED } });
		state.record("round-decided", {
			releaseCount: 0,
			advances: [advanceOf(first), advanceOf(second)],
			wakeAt: null,
		});

		state.apply("phase-reached", {
			applicationId: first,
			phase: { name: "analysis", sub: "flagged" },
			version: 1,
		});

		expect(state.toObject().advances).toEqual([advanceOf(second)]);
		expect(state.toObject().due).toBe(true);
	});

	it("keeps a move when the report is no newer than what is known", () => {
		const state = buildState({
			versionByApplication: { [first]: 2 },
			advances: [advanceOf(first)],
		});

		state.apply("phase-reached", { applicationId: first, phase: ANALYZED, version: 2 });

		expect(state.toObject().advances).toEqual([advanceOf(first)]);
	});

	it("carries out a round's results before deciding another", () => {
		const state = buildState({ toSignal: [first], advances: [advanceOf(second)], due: true });

		expect(state.determinePhase()).toEqual({ name: "selection", sub: "releasing" });

		state.record("applications-signalled", { applicationIds: [first] });
		expect(state.determinePhase()).toEqual({ name: "selection", sub: "advancing" });
	});

	it("changes nothing when a signal arrives, until the work loop applies it, oldest first", () => {
		const state = buildState();
		const flagged = { name: "analysis", sub: "flagged" } as const;
		state.addPendingSignal({
			signal: "phase-reached",
			payload: { applicationId: first, phase: ANALYZED, version: 1 },
		});
		state.addPendingSignal({
			signal: "phase-reached",
			payload: { applicationId: first, phase: flagged, version: 2 },
		});

		expect(state.hasPendingSignals()).toBe(true);
		expect(state.toObject().phaseByApplication).toEqual({});

		state.applyPendingSignals();

		expect(state.hasPendingSignals()).toBe(false);
		expect(state.toObject().phaseByApplication).toEqual({ [first]: flagged });
	});

	it("hands a pending signal on at continue-as-new", () => {
		const state = buildState();
		state.addPendingSignal({ signal: "credit-added", payload: {} });

		const handed = JobRunStateSchema.parse(state.toObject());
		const next = JobState.from(handed);
		next.applyPendingSignals();

		expect(handed.pendingSignals).toEqual([{ signal: "credit-added", payload: {} }]);
		expect(next.toObject().due).toBe(true);
	});

	it("is no longer due once a round is decided, until something is said after it", () => {
		const state = buildState({ due: true });

		state.record("round-decided", { releaseCount: 0, advances: [], wakeAt: null });
		expect(state.toObject().due).toBe(false);

		state.apply("credit-added", {});
		expect(state.toObject().due).toBe(true);
	});

	it("asks for a round once a candidate has waited long enough", () => {
		const state = buildState({ wakeAt: 5 });

		state.record("deadline-passed", {});

		expect(state.toObject().due).toBe(true);
		expect(state.wakeAt).toBeNull();
	});

	it("asks a round about those released, only counting those queued", () => {
		const phaseByApplication = {
			[first]: { name: "analysis", sub: "reading" },
			[second]: ANALYZED,
		} as const;

		expect(buildState({ queue: [first], phaseByApplication }).readRoundAsked()).toEqual({
			jobId,
			phaseByReleasedApplication: { [second]: ANALYZED },
			unreleasedCount: 1,
		});
	});
});
