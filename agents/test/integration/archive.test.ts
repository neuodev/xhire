/**
 * Archiving a call to the real bucket: r2dev locally, as agents/.env names it, under
 * applications/<id>/, a fresh application each test. Needs the local stack.
 */
import { log } from "@livekit/agents";
import { readObject } from "@test/r2";
import { newApplicationId } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

import type { CallFolder } from "@/archive";

/** archive.ts imported anew, so its bucket client is made from the environment now. */
async function freshArchive() {
	vi.resetModules();
	return import("@/archive");
}

/** A fresh call's folder, as buildCallFolder names a screening interview's, of an application apart. */
async function freshFolder(): Promise<CallFolder> {
	const { buildCallFolder } = await freshArchive();
	return buildCallFolder({
		applicationId: newApplicationId(),
		task: "screening-interview",
	});
}

/** The instance of the interview's room each call here is in, by its sid. */
const ROOM = "RM_integration";

describe("a call's record", () => {
	it("keeps the last request to Claude, even when many go out at once", async () => {
		const folder = await freshFolder();
		const { buildCallArchive } = await freshArchive();
		const archive = buildCallArchive({ folder, room: ROOM });
		for (const turn of [1, 2, 3, 4, 5]) archive.storeRequest(`{"turn":${turn}}`);
		await vi.waitFor(async () =>
			expect(await readObject(folder.record("request", ROOM))).toEqual({
				body: '{"turn":5}',
				type: "application/json",
			}),
		);
	});

	it("keeps the transcript as it grows, the latest over the one before", async () => {
		const folder = await freshFolder();
		const { buildCallArchive } = await freshArchive();
		const archive = buildCallArchive({ folder, room: ROOM });
		archive.storeTranscript({ items: [{ role: "assistant", content: ["Hi"] }] });
		await vi.waitFor(async () =>
			expect(JSON.parse((await readObject(folder.record("transcript", ROOM))).body)).toEqual({
				items: [{ role: "assistant", content: ["Hi"] }],
			}),
		);
		archive.storeTranscript({
			items: [
				{ role: "assistant", content: ["Hi"] },
				{ role: "user", content: ["Hello"] },
			],
		});
		await vi.waitFor(async () =>
			expect(
				JSON.parse((await readObject(folder.record("transcript", ROOM))).body).items,
			).toHaveLength(2),
		);
	});
});

it("logs a file it cannot store when the bucket refuses it, and the call goes on", async () => {
	/** R2's own bucket, with keys it does not know. */
	vi.stubEnv("NODE_ENV", "production");
	vi.stubEnv("R2_ACCESS_KEY_ID", "not-a-key");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "not-a-secret");
	const error = vi.spyOn(log(), "error");
	const { buildCallArchive, buildCallFolder } = await freshArchive();
	const folder = buildCallFolder({
		applicationId: newApplicationId(),
		task: "technical-interview",
	});
	expect(buildCallArchive({ folder, room: ROOM }).storeRequest("{}")).toBeUndefined();
	await vi.waitFor(() =>
		expect(error).toHaveBeenCalledWith(
			{ err: expect.any(Error), key: folder.record("request", ROOM) },
			"could not archive the call",
		),
	);
});
