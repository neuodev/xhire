/**
 * Archiving a call to the real bucket: r2dev locally, as agents/.env names it, under
 * applications/integration-test/. Needs the local stack.
 */
import { randomUUID } from "node:crypto";
import { log } from "@livekit/agents";
import { readObject } from "@test/r2";
import { describe, expect, it, vi } from "vitest";

/** archive.ts imported anew, so its bucket client is made from the environment now. */
async function freshArchive() {
	vi.resetModules();
	return import("@/archive");
}

/** A fresh call's folder, as callFolder names a screening call in its own room. */
async function freshFolder(): Promise<string> {
	const { callFolder } = await freshArchive();
	return callFolder({
		applicationId: "integration-test",
		task: "screening-interview",
		room: `screening-interview-${randomUUID()}`,
	});
}

describe("a call's record", () => {
	it("keeps the last request to Claude, even when many go out at once", async () => {
		const folder = await freshFolder();
		const { callArchive } = await freshArchive();
		const archive = callArchive(folder);
		for (const turn of [1, 2, 3, 4, 5]) archive.request(`{"turn":${turn}}`);
		await vi.waitFor(async () =>
			expect(await readObject(`${folder}/request.json`)).toEqual({
				body: '{"turn":5}',
				type: "application/json",
			}),
		);
	});

	it("keeps the transcript as it grows, the latest over the one before", async () => {
		const folder = await freshFolder();
		const { callArchive } = await freshArchive();
		const archive = callArchive(folder);
		archive.transcript({ items: [{ role: "assistant", content: ["Hi"] }] });
		await vi.waitFor(async () =>
			expect(JSON.parse((await readObject(`${folder}/transcript.json`)).body)).toEqual({
				items: [{ role: "assistant", content: ["Hi"] }],
			}),
		);
		archive.transcript({
			items: [
				{ role: "assistant", content: ["Hi"] },
				{ role: "user", content: ["Hello"] },
			],
		});
		await vi.waitFor(async () =>
			expect(JSON.parse((await readObject(`${folder}/transcript.json`)).body).items).toHaveLength(
				2,
			),
		);
	});
});

it("logs a file it cannot store when the bucket does not answer, and the call goes on", async () => {
	vi.stubEnv("R2_S3_ENDPOINT", "http://127.0.0.1:9");
	const error = vi.spyOn(log(), "error");
	const { callArchive, callFolder } = await freshArchive();
	const folder = callFolder({
		applicationId: "integration-test",
		task: "technical-interview",
		room: "room",
	});
	expect(callArchive(folder).request("{}")).toBeUndefined();
	await vi.waitFor(() =>
		expect(error).toHaveBeenCalledWith(
			{ err: expect.any(Error), key: `${folder}/request.json` },
			"could not archive the call",
		),
	);
});

it("has no folder for a room the agent has not joined", async () => {
	const { callFolder } = await freshArchive();
	expect(() =>
		callFolder({ applicationId: "integration-test", task: "screening-interview", room: undefined }),
	).toThrow("A room has no name until the agent connects to it");
});
