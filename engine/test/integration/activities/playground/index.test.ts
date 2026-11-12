/** The call playground's workflow's reads and writes of its call's row, on a real database in memory. */
import { memoryDb } from "@test/db";
import { newPlaygroundCallId, playgroundCall, TESTER } from "@test/playground";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import {
	failPlaygroundCall,
	markPlaygroundRecorded,
	readPlaygroundCall,
	savePlaygroundVideo,
} from "@/activities/playground";

beforeAll(() => {
	memoryDb();
});

/** When Egress finished, in ms since the epoch, and a later retry's clock. */
const RECORDED_AT = 1_790_000_200_000;
const RETRIED_AT = 1_790_000_260_000;

/** Where the call's video is kept. */
const VIDEO = "playground/calls/5d1c/final.mp4";

describe("readPlaygroundCall", () => {
	it("reads the call as its row stands, every step still to come", async () => {
		const id = await playgroundCall();

		expect(await readPlaygroundCall(id)).toMatchObject({
			id,
			createdBy: TESTER,
			recordedAt: null,
			video: null,
			failure: null,
		});
	});

	it("reads null for a call no row is kept for", async () => {
		expect(await readPlaygroundCall(newPlaygroundCallId())).toBeNull();
	});
});

describe("markPlaygroundRecorded", () => {
	it("marks the recordings written once, a retry keeping the first time", async () => {
		const id = await playgroundCall();

		await markPlaygroundRecorded({ id, at: RECORDED_AT });
		await markPlaygroundRecorded({ id, at: RETRIED_AT });

		expect((await models.playground.byId(id))?.recordedAt).toBe(RECORDED_AT);
	});
});

describe("savePlaygroundVideo", () => {
	it("keeps the video's key, the same however often retried", async () => {
		const id = await playgroundCall();

		await savePlaygroundVideo({ id, video: VIDEO });
		await savePlaygroundVideo({ id, video: VIDEO });

		expect((await models.playground.byId(id))?.video).toBe(VIDEO);
	});
});

describe("failPlaygroundCall", () => {
	it("keeps why the video failed", async () => {
		const id = await playgroundCall();

		await failPlaygroundCall({ id, failure: "ffmpeg exited with code 1" });

		expect(await models.playground.byId(id)).toMatchObject({
			video: null,
			failure: "ffmpeg exited with code 1",
		});
	});
});
