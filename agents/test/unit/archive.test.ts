import { log } from "@livekit/agents";
import {
	ApplicationIdSchema,
	DEFAULT_SETUP,
	InterviewIdSchema,
	PlaygroundCallIdSchema,
} from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
	buildCallArchive,
	buildCallFolder,
	buildInterviewFolder,
	buildPlaygroundFolder,
} from "@/archive";

/** The application whose calls are filed. */
const APPLICATION = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** The playground test call whose files are filed. */
const CALL_ID = PlaygroundCallIdSchema.parse("5d1c8e2a-3b4f-4a6d-9c7e-1f2a3b4c5d6e");

/** R2's S3 API, faked: what each archived file sends it. */
const s3 = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("@aws-sdk/client-s3")>();
	class S3Client {
		send = s3.send;
	}
	return { ...sdk, S3Client };
});

/** The folder of the application's screening interview's calls, a preview call's, in xhire-preview. */
const FOLDER = buildInterviewFolder({
	applicationId: APPLICATION,
	task: "screening-interview",
	deployment: "preview",
});

/** Its key, as the files below are named in it. */
const CALLS = `applications/${APPLICATION}/interviews/screening/calls`;

/** The instance of the interview's room the call is in, by its sid. */
const ROOM = "RM_9kFi";

/** The call's archive, in FOLDER, in ROOM. */
const CALL = { folder: FOLDER, room: ROOM };

/** The keys of the files stored so far, in order. */
function storedKeys(): unknown[] {
	return s3.send.mock.calls.map(([command]) => command.input.Key);
}

beforeEach(() => {
	vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
	s3.send.mockResolvedValue({});
});

describe("buildInterviewFolder", () => {
	it.each([
		["screening-interview", "screening"],
		["technical-interview", "technical"],
	] as const)("files a %s's calls in its application's %s folder", (task, kind) => {
		const folder = buildInterviewFolder({ applicationId: APPLICATION, task, deployment: "main" });
		const calls = `applications/${APPLICATION}/interviews/${kind}/calls`;

		expect(folder.record("transcript", ROOM)).toBe(`${calls}/transcript-${ROOM}.json`);
		expect(folder.audio()).toBe(`${calls}/audio-{utc}`);
		expect(folder.camera("TR_1")).toBe(`${calls}/camera-TR_1-{utc}`);
	});

	it.each([
		["main", "xhire"],
		["preview", "xhire-preview"],
	] as const)("keeps a %s call's folder in the %s bucket", (deployment, bucket) => {
		const folder = buildInterviewFolder({
			applicationId: APPLICATION,
			task: "technical-interview",
			deployment,
		});
		expect(folder.bucket).toBe(bucket);
	});
});

describe("buildPlaygroundFolder", () => {
	it("files a playground call's files in its own folder, under no application", () => {
		const folder = buildPlaygroundFolder({ callId: CALL_ID, deployment: "main" });
		const calls = `playground/calls/${CALL_ID}`;

		expect(folder.record("request", ROOM)).toBe(`${calls}/request-${ROOM}.json`);
		expect(folder.audio()).toBe(`${calls}/audio-{utc}`);
		expect(folder.camera("TR_1")).toBe(`${calls}/camera-TR_1-{utc}`);
	});

	it.each([
		["main", "xhire"],
		["preview", "xhire-preview"],
	] as const)("keeps a %s test call's folder in the %s bucket", (deployment, bucket) => {
		expect(buildPlaygroundFolder({ callId: CALL_ID, deployment }).bucket).toBe(bucket);
	});
});

describe("buildCallFolder", () => {
	it("files an interview's call under its application, by its kind", () => {
		const folder = buildCallFolder({
			task: "technical-interview",
			deployment: "main",
			applicationId: APPLICATION,
			interviewId: InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c"),
			locale: "ar",
			voice: DEFAULT_SETUP,
			container: null,
			candidate: { name: "Galal" },
		});

		expect(folder.bucket).toBe("xhire");
		expect(folder.audio()).toBe(
			`applications/${APPLICATION}/interviews/technical/calls/audio-{utc}`,
		);
	});

	it("files a playground call in its own folder, in its deployment's bucket", () => {
		const folder = buildCallFolder({
			task: "playground-call",
			deployment: "preview",
			callId: CALL_ID,
			locale: "en",
			voice: DEFAULT_SETUP,
			container: null,
			caller: { name: "Galal" },
		});

		expect(folder.bucket).toBe("xhire-preview");
		expect(folder.record("transcript", ROOM)).toBe(
			`playground/calls/${CALL_ID}/transcript-${ROOM}.json`,
		);
	});
});

describe("buildCallArchive", () => {
	it("keeps each instance of the room's files apart, so a call joined again writes its own", async () => {
		buildCallArchive(CALL).storeTranscript({ items: ["first call"] });
		buildCallArchive({ folder: FOLDER, room: "RM_2nd" }).storeTranscript({
			items: ["second call"],
		});
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
		expect(storedKeys()).toEqual([
			`${CALLS}/transcript-${ROOM}.json`,
			`${CALLS}/transcript-RM_2nd.json`,
		]);
	});

	it("stores where the candidate went, under the call's own file", async () => {
		buildCallArchive(CALL).storeEditorMoves([{ path: "a.ts", at: 1 }]);
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(1));
		expect(storedKeys()).toEqual([`${CALLS}/editor-${ROOM}.json`]);
	});

	it("stores each request as it is sent, over the one before", async () => {
		const archive = buildCallArchive(CALL);
		archive.storeRequest('{"model":"claude-haiku-5-5","messages":[]}');
		archive.storeRequest('{"model":"claude-haiku-5-5","messages":[{"role":"user"}]}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
		expect(storedKeys()).toEqual([
			`${CALLS}/request-${ROOM}.json`,
			`${CALLS}/request-${ROOM}.json`,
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
		const archive = buildCallArchive(CALL);
		archive.storeRequest('{"turn":1}');
		/** Turns 2 to 4 come while turn 1 uploads: 2 and 3 give way to 4 before they start. */
		archive.storeRequest('{"turn":2}');
		archive.storeRequest('{"turn":3}');
		archive.storeRequest('{"turn":4}');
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
		const archive = buildCallArchive(CALL);
		archive.storeTranscript({ items: [] });
		archive.storeRequest('{"turn":1}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
		expect(storedKeys()).toEqual([
			`${CALLS}/transcript-${ROOM}.json`,
			`${CALLS}/request-${ROOM}.json`,
		]);
	});

	it("uploads again once idle, when a new version comes after the last one is stored", async () => {
		const archive = buildCallArchive(CALL);
		archive.storeRequest('{"turn":1}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(1));
		await new Promise((resolve) => setTimeout(resolve));
		archive.storeRequest('{"turn":2}');
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
	});

	it("keeps a file's writes going after one fails", async () => {
		s3.send.mockRejectedValueOnce(new Error("SlowDown"));
		const archive = buildCallArchive(CALL);
		archive.storeTranscript({ items: [] });
		archive.storeTranscript({ items: [{ role: "user" }] });
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalledTimes(2));
	});

	it("does not hold a request up while it is stored", () => {
		s3.send.mockReturnValue(new Promise(() => undefined));
		const archive = buildCallArchive(CALL);
		expect(archive.storeRequest("{}")).toBeUndefined();
	});

	it("stores the transcript, readable, over the one before", async () => {
		const archive = buildCallArchive(CALL);
		archive.storeTranscript({ items: [{ role: "assistant", content: ["Hi"] }] });
		await vi.waitFor(() => expect(s3.send).toHaveBeenCalled());
		expect(s3.send).toHaveBeenCalledWith(
			expect.objectContaining({
				input: expect.objectContaining({
					Bucket: "xhire-preview",
					Key: `${CALLS}/transcript-${ROOM}.json`,
					Body: JSON.stringify({ items: [{ role: "assistant", content: ["Hi"] }] }, null, 2),
				}),
			}),
		);
	});

	it("logs a file it cannot store, and the call goes on", async () => {
		const error = vi.spyOn(log(), "error");
		s3.send.mockRejectedValueOnce(new Error("AccessDenied"));
		buildCallArchive(CALL).storeRequest("{}");
		await vi.waitFor(() => expect(error).toHaveBeenCalled());
		expect(error).toHaveBeenCalledWith(
			{ err: new Error("AccessDenied"), key: `${CALLS}/request-${ROOM}.json` },
			"could not archive the call",
		);
	});
});
