/**
 * Archiving a call to the real bucket: r2dev locally, as agents/.env names it, under
 * applications/<id>/, a fresh application each test, or playground/calls/<id>/ for a playground
 * test call. Needs the local stack.
 */
import { randomUUID } from "node:crypto";
import { log } from "@livekit/agents";
import { readObject } from "@test/r2";
import {
	DEFAULT_SETUP,
	newApplicationId,
	newInterviewId,
	PlaygroundCallIdSchema,
} from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

import type { CallFolder } from "@/archive";

/** archive.ts imported anew, so its bucket client is made from the environment now. */
async function freshArchive() {
	vi.resetModules();
	return import("@/archive");
}

/**
 * A fresh call's folder, as buildInterviewFolder names a screening interview's, of an application
 * apart, a main call's, as the local stack is main alone.
 */
async function freshFolder(): Promise<CallFolder> {
	const { buildInterviewFolder } = await freshArchive();
	return buildInterviewFolder({
		applicationId: newApplicationId(),
		task: "screening-interview",
		deployment: "main",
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

describe("a playground call's record", () => {
	it("is kept in the call's own folder, under no application, as its dispatch names it", async () => {
		const { buildCallArchive, buildCallFolder } = await freshArchive();
		const callId = PlaygroundCallIdSchema.parse(randomUUID());
		const folder = buildCallFolder({
			task: "playground-call",
			deployment: "main",
			callId,
			locale: "en",
			voice: DEFAULT_SETUP,
			container: null,
			caller: { name: "Galal" },
		});

		buildCallArchive({ folder, room: ROOM }).storeRequest('{"turn":1}');

		await vi.waitFor(async () =>
			expect(await readObject(`playground/calls/${callId}/request-${ROOM}.json`)).toEqual({
				body: '{"turn":1}',
				type: "application/json",
			}),
		);
	});

	it("records into its own folder, as Egress names the files", async () => {
		const { buildPlaygroundFolder } = await freshArchive();
		const callId = PlaygroundCallIdSchema.parse(randomUUID());
		const folder = buildPlaygroundFolder({ callId, deployment: "preview" });

		expect(folder.bucket).toBe("xhire-preview");
		expect(folder.audio()).toBe(`playground/calls/${callId}/audio-{utc}`);
		expect(folder.camera("TR_1")).toBe(`playground/calls/${callId}/camera-TR_1-{utc}`);
	});
});

describe("an interview's call's folder, as its dispatch names it", () => {
	it("is under its application, by its kind", async () => {
		const { buildCallFolder } = await freshArchive();
		const applicationId = newApplicationId();
		const folder = buildCallFolder({
			task: "screening-interview",
			deployment: "main",
			applicationId,
			interviewId: newInterviewId(),
			locale: "ar",
			voice: DEFAULT_SETUP,
			container: null,
			candidate: { name: "Galal" },
		});

		expect(folder.record("transcript", ROOM)).toBe(
			`applications/${applicationId}/interviews/screening/calls/transcript-${ROOM}.json`,
		);
	});
});

it("logs a file it cannot store when the bucket refuses it, and the call goes on", async () => {
	/** R2's own bucket, with keys it does not know. */
	vi.stubEnv("NODE_ENV", "production");
	vi.stubEnv("R2_ACCESS_KEY_ID", "not-a-key");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "not-a-secret");
	const error = vi.spyOn(log(), "error");
	const { buildCallArchive, buildInterviewFolder } = await freshArchive();
	const folder = buildInterviewFolder({
		applicationId: newApplicationId(),
		task: "technical-interview",
		deployment: "preview",
	});
	expect(buildCallArchive({ folder, room: ROOM }).storeRequest("{}")).toBeUndefined();
	await vi.waitFor(() =>
		expect(error).toHaveBeenCalledWith(
			{ err: expect.any(Error), key: folder.record("request", ROOM) },
			"could not archive the call",
		),
	);
});
