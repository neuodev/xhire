/**
 * Test calls at each step, for the test calls' stories (list, details and calls): one call, made on
 * 12 Nov 2026 on the first container, then each step it reaches in turn, its render failing in one,
 * and made in development, on no container, in another; and a list of one of each, the latest
 * first, as the page lists them. Never imported by the app.
 */
import {
	asUserId,
	DEFAULT_SETUP,
	type Duration,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	sleep,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";

/** When the sample call was made, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const MADE_AT = 1_794_499_200_000;

/** The call just made, on the first container: every step after that still to come. */
export const MADE: PlaygroundCall = {
	id: PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03"),
	createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	locale: "ar",
	voice: DEFAULT_SETUP,
	container: VoiceAgentContainerIdSchema.parse("voice-agent-0"),
	createdAt: MADE_AT,
	joinedAt: null,
	endedAt: null,
	recordedAt: null,
	video: null,
	failure: null,
};

/** The assistant joined 12 s after (12.4 s rounded), and is in the call. */
export const JOINED: PlaygroundCall = { ...MADE, joinedAt: MADE_AT + 12_400 };

/** The call ended 184 s later; its recording is being saved. */
export const ENDED: PlaygroundCall = { ...JOINED, endedAt: MADE_AT + 196_400 };

/** The recording saved 6 s later; the video renders. */
export const RECORDED: PlaygroundCall = { ...ENDED, recordedAt: MADE_AT + 202_400 };

/** The video built. */
export const RENDERED: PlaygroundCall = {
	...RECORDED,
	video: "playground/calls/5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03/final.mp4",
};

/** The render failed: no recording was found. */
export const FAILED: PlaygroundCall = {
	...ENDED,
	failure: "No recordings in playground/calls/5d1c…",
};

/** Made under `next dev`, in English, on OpenAI's Live model: no container, the local agent. */
export const LOCAL: PlaygroundCall = {
	...JOINED,
	id: PlaygroundCallIdSchema.parse("9a7e2c41-3d5b-4f8a-b1c6-7e2d9f0a4b18"),
	locale: "en",
	voice: { kind: "live", voice: "cinder" },
	container: null,
};

/** A minute, in ms, between the calls of EVERY_STATE, the latest first. */
const MINUTE_MS = 60_000;

/** The digits of a UUID's last group, which the sample ids count in. */
const UUID_TAIL = 12;

/**
 * A sample call's id, from a prefix and its place in a list:
 *   ("00000000", 3) → 00000000-0000-4000-8000-000000000003
 */
export function buildCallId(prefix: string, index: number): PlaygroundCallId {
	return PlaygroundCallIdSchema.parse(
		`${prefix}-0000-4000-8000-${String(index).padStart(UUID_TAIL, "0")}`,
	);
}

/**
 * `call` made at `createdAt` instead, each step it reached moved with it, so what each took holds:
 *   made at 1,000, joined at 13,400; moved to 61,000 → joined at 73,400 (still 12 s after)
 */
function moveCall(call: PlaygroundCall, createdAt: number): PlaygroundCall {
	const by = createdAt - call.createdAt;
	return {
		...call,
		createdAt,
		joinedAt: moveTime(call.joinedAt, by),
		endedAt: moveTime(call.endedAt, by),
		recordedAt: moveTime(call.recordedAt, by),
	};
}

/** A step's time moved `by` ms; a step not reached stays so. */
function moveTime(at: number | null, by: number): number | null {
	if (at === null) return null;
	return at + by;
}

/**
 * One call in each state, each a minute before the one above it, today: waiting on the assistant,
 * in the call, saving the recording, rendering, rendered, failed, and on the local agent.
 */
export const EVERY_STATE: PlaygroundCall[] = [
	MADE,
	JOINED,
	ENDED,
	RECORDED,
	RENDERED,
	FAILED,
	LOCAL,
].map((call, index) =>
	moveCall({ ...call, id: buildCallId("00000000", index) }, Date.now() - index * MINUTE_MS),
);

/** A `read` that finds nothing new, so the pane keeps its call as the list had it. */
export async function readNothing(): Promise<null> {
	return null;
}

/** How long a delete takes in the stories. */
const REMOVE_TIME: Duration = "1s";

/** A `remove` that deletes the call in a second, as deletePlaygroundCall would. */
export async function removeInASecond(): Promise<void> {
	await sleep(REMOVE_TIME);
}
