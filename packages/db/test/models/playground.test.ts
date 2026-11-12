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
		createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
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

	it("pages the calls the latest first, ties by id, each page after the last one's cursor", async () => {
		const ids = ["1", "2", "3"].map((digit) =>
			PlaygroundCallIdSchema.parse(`00000000-0000-4000-8000-00000000000${digit}`),
		);
		const [first, second, third] = ids;
		if (first === undefined || second === undefined || third === undefined) throw new Error("ids");
		/** Later than every call the other tests made (at 1,000 ms), so these three lead the list. */
		await playground.create({ ...newCall(), id: first, createdAt: 5_000 });
		await playground.create({ ...newCall(), id: second, createdAt: 9_000 });
		await playground.create({ ...newCall(), id: third, createdAt: 9_000 });

		const top = await playground.page({ limit: 2, after: null });
		expect(top.items.map((call) => call.id)).toEqual([second, third]);
		const next = await playground.page({ limit: 1, after: top.next });
		expect(next.items.map((call) => call.id)).toEqual([first]);
		const all = await playground.page({ limit: 100, after: null });
		expect(all.next).toBeNull();
	});

	it("deletes a call, and changes nothing when it is gone already", async () => {
		const call = newCall();
		await playground.create(call);
		await playground.delete(call.id);
		expect(await playground.byId(call.id)).toBeNull();
		await expect(playground.delete(call.id)).resolves.toBeUndefined();
	});

	it("refuses a cursor that is not this list's", async () => {
		await expect(playground.page({ limit: 2, after: "nope" })).rejects.toThrow(
			"Not a cursor of this list",
		);
	});

	it("fails a row whose voice is not a setup", async () => {
		const call = newCall();
		await playground.create(call);
		await db.updateTable("playgroundCalls").set({ voice: "{" }).where("id", "=", call.id).execute();

		await expect(playground.byId(call.id)).rejects.toThrow();
	});
});
