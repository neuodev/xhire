import { log } from "@livekit/agents";
import { Room } from "@livekit/rtc-node";
import { made } from "@test/livekit";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { announceInterviewEnd } from "@/interview/tools";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const interviewId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";

/** The longest the signal is retried for, in ms: 1 + 2 + 4 + 8 s (tools.ts, END_SIGNAL_RETRY). */
const RETRIES_MS = 15_000;

/** What Temporal answers a signal it accepted. */
function accepted(): Response {
	return new Response(JSON.stringify({ runId: "run" }));
}

/** What Temporal answers while it is down. */
function unavailable(): Response {
	return new Response("unavailable", { status: 503 });
}

/** The interview's end announced in a room whose publishing is `publishData`. */
function announce(publishData: () => Promise<void>): Promise<void> {
	const room = made(Room.prototype, { localParticipant: { publishData } });
	return announceInterviewEnd({ applicationId, interviewId, room, reason: "covered" });
}

beforeEach(() => {
	vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
});

describe("announceInterviewEnd", () => {
	it("tells the call at once, while the signal is still being tried again", async () => {
		const fetch = vi.fn<() => Promise<Response>>();
		fetch.mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(accepted());
		vi.stubGlobal("fetch", fetch);
		const publishData = vi.fn(async () => {});
		vi.useFakeTimers();

		const announced = announce(publishData);
		await vi.advanceTimersByTimeAsync(0);
		expect(publishData).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await announced;
		vi.useRealTimers();
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it("still tells the call, and logs why, when the signal never gets through", async () => {
		const error = vi.spyOn(log(), "error");
		const fetch = vi.fn(async () => unavailable());
		vi.stubGlobal("fetch", fetch);
		const publishData = vi.fn(async () => {});
		vi.useFakeTimers();

		const announced = announce(publishData);
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await announced;
		vi.useRealTimers();

		expect(fetch).toHaveBeenCalledTimes(5);
		expect(publishData).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalledWith(
			{ err: expect.any(Error), interviewId },
			"could not tell the workflow it ended",
		);
	});

	it("still sends the signal, and logs why, when the call cannot be told", async () => {
		const error = vi.spyOn(log(), "error");
		const fetch = vi.fn(async () => accepted());
		vi.stubGlobal("fetch", fetch);

		await announce(async () => {
			throw new Error("the room is closed");
		});

		expect(fetch).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalledWith(
			{ err: new Error("the room is closed"), interviewId },
			"could not tell the call it ended",
		);
	});
});
