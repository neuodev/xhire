import {
	asUserId,
	DEFAULT_SETUP,
	PlaygroundCallIdSchema,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { type NewPlaygroundCall, Playground } from "@/models/playground";

const playground = new Playground();

/** A test call as web makes it: on the default pipeline, seated on the first container. */
function newCall(): NewPlaygroundCall {
	return {
		id: PlaygroundCallIdSchema.parse(crypto.randomUUID()),
		createdBy: asUserId("user_2Z"),
		locale: "en",
		voice: DEFAULT_SETUP,
		container: VoiceAgentContainerIdSchema.parse("voice-agent-0"),
		createdAt: 1_000,
	};
}

describe("Playground", () => {
	it("keeps a new call with its voice, every step still to come", async () => {
		const call = newCall();
		await playground.create(call);

		expect(await playground.byId(call.id)).toEqual({
			...call,
			joinedAt: null,
			endedAt: null,
			recordedAt: null,
			video: null,
			failure: null,
		});
	});

	it("keeps a development call, seated on no container", async () => {
		const call = { ...newCall(), container: null };
		await playground.create(call);

		expect((await playground.byId(call.id))?.container).toBeNull();
	});

	it("finds no call by an id it never kept", async () => {
		expect(await playground.byId(newCall().id)).toBeNull();
	});

	it("marks each step once, keeping its first time", async () => {
		const call = newCall();
		await playground.create(call);
		await playground.markJoined({ id: call.id, at: 4_000 });
		await playground.markJoined({ id: call.id, at: 9_000 });
		await playground.markEnded({ id: call.id, at: 190_000 });
		await playground.markEnded({ id: call.id, at: 195_000 });
		await playground.markRecorded({ id: call.id, at: 200_000 });
		await playground.markRecorded({ id: call.id, at: 205_000 });

		expect(await playground.byId(call.id)).toMatchObject({
			joinedAt: 4_000,
			endedAt: 190_000,
			recordedAt: 200_000,
		});
	});

	it("keeps the final video's key", async () => {
		const call = newCall();
		await playground.create(call);
		const video = `playground/calls/${call.id}/final.mp4`;
		await playground.saveVideo({ id: call.id, video });

		expect((await playground.byId(call.id))?.video).toBe(video);
	});

	it("keeps why building the video failed", async () => {
		const call = newCall();
		await playground.create(call);
		await playground.fail({ id: call.id, failure: "ffmpeg exited with code 1" });

		expect((await playground.byId(call.id))?.failure).toBe("ffmpeg exited with code 1");
	});

	it("refuses an empty video key or failure", async () => {
		const call = newCall();
		await playground.create(call);

		await expect(playground.saveVideo({ id: call.id, video: "" })).rejects.toThrow();
		await expect(playground.fail({ id: call.id, failure: "" })).rejects.toThrow();
	});

	it("fails a row whose voice is not a setup", async () => {
		const call = newCall();
		await playground.create(call);
		await db.updateTable("playgroundCalls").set({ voice: "{" }).where("id", "=", call.id).execute();

		await expect(playground.byId(call.id)).rejects.toThrow();
	});
});
