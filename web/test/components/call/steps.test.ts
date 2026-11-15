import {
	asUserId,
	DEFAULT_SETUP,
	PlaygroundCallIdSchema,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { buildSteps, isSettled, readCurrentStep } from "@/components/call/steps";

/** A call just made, on the first container, at 1,000 ms: every step after it still to come. */
const MADE: PlaygroundCall = {
	id: PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03"),
	createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	locale: "ar",
	voice: DEFAULT_SETUP,
	container: VoiceAgentContainerIdSchema.parse("voice-agent-0"),
	createdAt: 1_000,
	joinedAt: null,
	endedAt: null,
	recordedAt: null,
	video: null,
	failure: null,
};

/** The same call, every step reached: joined 12.4 s after, ended 184 s later, recorded 6 s later. */
const RENDERED: PlaygroundCall = {
	...MADE,
	joinedAt: 13_400,
	endedAt: 197_400,
	recordedAt: 203_400,
	video: "playground/calls/5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03/final.mp4",
};

/** Each step's status, in order. */
function readStatuses(call: PlaygroundCall) {
	return buildSteps(call).map((step) => step.status);
}

describe("buildSteps", () => {
	it("waits on the assistant once the call is made", () => {
		expect(readStatuses(MADE)).toEqual(["done", "in-progress", "todo", "todo", "todo"]);
	});

	it("marks every step done once the video is built, with what each took", () => {
		expect(buildSteps(RENDERED)).toEqual([
			{ name: "container", status: "done", seconds: null },
			{ name: "joined", status: "done", seconds: 12 },
			{ name: "ended", status: "done", seconds: 184 },
			{ name: "recorded", status: "done", seconds: 6 },
			{ name: "rendered", status: "done", seconds: null },
		]);
	});

	it("renders once the recording is saved", () => {
		const recorded = { ...RENDERED, video: null };
		expect(readStatuses(recorded)).toEqual(["done", "done", "done", "done", "in-progress"]);
	});

	it("fails the step the render stopped at, and leaves the rest to come", () => {
		const failed = { ...RENDERED, recordedAt: null, video: null, failure: "no recordings" };
		expect(readStatuses(failed)).toEqual(["done", "done", "done", "failed", "todo"]);
	});
});

describe("readCurrentStep", () => {
	it("is the step under way, the one that failed, or the last once all are done", () => {
		expect(readCurrentStep({ ...MADE, joinedAt: 13_400 })).toMatchObject({
			name: "ended",
			status: "in-progress",
		});
		expect(
			readCurrentStep({ ...RENDERED, recordedAt: null, video: null, failure: "no recordings" }),
		).toMatchObject({ name: "recorded", status: "failed" });
		expect(readCurrentStep(RENDERED)).toEqual({ name: "rendered", status: "done", seconds: null });
	});
});

describe("isSettled", () => {
	it("waits until the video is built or its render failed", () => {
		expect(isSettled(MADE)).toBe(false);
		expect(isSettled(RENDERED)).toBe(true);
		expect(isSettled({ ...MADE, failure: "no recordings" })).toBe(true);
	});
});
