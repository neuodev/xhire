import { log } from "@livekit/agents";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { callArchive, callFolder } from "@/archive";

/** R2's S3 API, faked: what each archived file sends it. */
const s3 = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("@aws-sdk/client-s3")>();
	class S3Client {
		send = s3.send;
	}
	return { ...sdk, S3Client };
});

/** The folder of application 0b6f's screening interview's calls. */
const FOLDER = "applications/0b6f/interviews/screening";

/** The instance of the interview's room the call is in, by its sid. */
const ROOM = "RM_9kFi";

/** The call's archive, in FOLDER, in ROOM. */
const CALL = { folder: FOLDER, room: ROOM };

/** The keys of the files stored so far, in order. */
function storedKeys(): unknown[] {
	return s3.send.mock.calls.map(([command]) => command.input.Key);
}

beforeEach(() => {
	vi.stubEnv("R2_S3_ENDPOINT", "http://localhost:9100");
	vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
	vi.stubEnv("R2_BUCKET", "xhire");
	s3.send.mockResolvedValue({});
});

describe("callFolder", () => {
	it.each([
		["screening-interview", "screening"],
		["technical-interview", "technical"],
	] as const)("files a %s's calls in its application's %s folder", (task, kind) => {
		expect(callFolder({ applicationId: "0b6f", task })).toBe(
			`applications/0b6f/interviews/${kind}`,
		);
	});
});

describe("callArchive", () => {
	it("keeps each instance of the room's files apart, so a call joined again writes its own", async () => {
		callArchive(CALL).transcript({ items: ["first call"] });
		callArchive({ folder: FOLDER, room: "RM_2nd" }).transcript({ items: ["second call"] });
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
		expect(storedKeys()).toEqual([
			`${FOLDER}/transcript-${ROOM}.json`,
			`${FOLDER}/transcript-RM_2nd.json`,
		]);
	});

	it("stores each request as it is sent, over the one before", async () => {
		const archive = callArchive(CALL);
		archive.request('{"model":"claude-haiku-5-5","messages":[]}');
		archive.request('{"model":"claude-haiku-5-5","messages":[{"role":"user"}]}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
		expect(storedKeys()).toEqual([
			`${FOLDER}/request-${ROOM}.json`,
			`${FOLDER}/request-${ROOM}.json`,
		]);
		expect(s3.send).toHaveBeenLastCalledWith(
			expect.objectContaining({
				input: expect.objectContaining({
					Body: '{"model":"claude-haiku-5-5","messages":[{"role":"user"}]}',
					ContentType: "application/json",
				}),
			}),
		);
	});

	it("drops the versions waiting behind an upload, sending only the newest next", async () => {
		/** The first upload, held open until the test lets it finish. */
		let finish: () => void = () => undefined;
		s3.send.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finish = () => resolve();
			}),
		);
		const archive = callArchive(CALL);
		archive.request('{"turn":1}');
		/** Turns 2 to 4 come while turn 1 uploads: 2 and 3 give way to 4 before they start. */
		archive.request('{"turn":2}');
		archive.request('{"turn":3}');
		archive.request('{"turn":4}');
		await new Promise((resolve) => setTimeout(resolve));
		expect(s3.send).toHaveBeenCalledTimes(1);
		finish();
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
		await new Promise((resolve) => setTimeout(resolve));
		expect(s3.send).toHaveBeenCalledTimes(2);
		expect(s3.send).toHaveBeenLastCalledWith(
			expect.objectContaining({ input: expect.objectContaining({ Body: '{"turn":4}' }) }),
		);
	});

	it("uploads each file on its own, the request not waiting on the transcript", async () => {
		s3.send.mockReturnValueOnce(new Promise(() => undefined));
		const archive = callArchive(CALL);
		archive.transcript({ items: [] });
		archive.request('{"turn":1}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
		expect(storedKeys()).toEqual([
			`${FOLDER}/transcript-${ROOM}.json`,
			`${FOLDER}/request-${ROOM}.json`,
		]);
	});

	it("uploads again once idle, when a new version comes after the last one is stored", async () => {
		const archive = callArchive(CALL);
		archive.request('{"turn":1}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(1));
		await new Promise((resolve) => setTimeout(resolve));
		archive.request('{"turn":2}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
	});

	it("keeps a file's writes going after one fails", async () => {
		s3.send.mockRejectedValueOnce(new Error("SlowDown"));
		const archive = callArchive(CALL);
		archive.transcript({ items: [] });
		archive.transcript({ items: [{ role: "user" }] });
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
	});

	it("does not hold a request up while it is stored", () => {
		s3.send.mockReturnValue(new Promise(() => undefined));
		const archive = callArchive(CALL);
		expect(archive.request("{}")).toBeUndefined();
	});

	it("stores the transcript, readable, over the one before", async () => {
		const archive = callArchive(CALL);
		archive.transcript({ items: [{ role: "assistant", content: ["Hi"] }] });
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalled());
		expect(s3.send).toHaveBeenCalledWith(
			expect.objectContaining({
				input: expect.objectContaining({
					Key: `${FOLDER}/transcript-${ROOM}.json`,
					Body: JSON.stringify({ items: [{ role: "assistant", content: ["Hi"] }] }, null, 2),
				}),
			}),
		);
	});

	it("logs a file it cannot store, and the call goes on", async () => {
		const error = vi.spyOn(log(), "error");
		s3.send.mockRejectedValueOnce(new Error("AccessDenied"));
		callArchive(CALL).request("{}");
		await vi.waitFor(() => expect(error).toHaveBeenCalled());
		expect(error).toHaveBeenCalledWith(
			{ err: new Error("AccessDenied"), key: `${FOLDER}/request-${ROOM}.json` },
			"could not archive the call",
		);
	});
});
