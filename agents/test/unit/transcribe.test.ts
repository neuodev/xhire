import { APIConnectionError, stt } from "@livekit/agents";
import { AudioFrame } from "@livekit/rtc-node";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GeminiSTT, TRANSCRIBE_MODEL } from "@/transcribe";

/** A session on the fake model: what it was sent, and whether it was closed. */
type FakeSession = {
	callbacks: {
		onmessage(message: unknown): void;
		onclose(event: { code: number; reason: string }): void;
		onerror(error: { message: string }): void;
	};
	config: unknown;
	sent: unknown[];
	close: ReturnType<typeof vi.fn>;
	sendRealtimeInput: ReturnType<typeof vi.fn>;
};

/**
 * The fake Google client: what each client was made with, the sessions opened, and how the next
 * connections fail.
 */
const google = vi.hoisted(
	(): { clients: unknown[]; sessions: FakeSession[]; failures: Error[] } => ({
		clients: [],
		sessions: [],
		failures: [],
	}),
);

vi.mock("@google/genai", () => ({
	Modality: { TEXT: "TEXT" },
	AudioTranscriptionConfigMode: { SMART: "SMART" },
	GoogleGenAI: class {
		constructor(options: unknown) {
			google.clients.push(options);
		}
		live = {
			connect: async (request: { config: unknown; callbacks: FakeSession["callbacks"] }) => {
				const failure = google.failures.shift();
				if (failure !== undefined) throw failure;
				const sent: unknown[] = [];
				const session = {
					config: request.config,
					callbacks: request.callbacks,
					sent,
					close: vi.fn(),
					sendRealtimeInput: vi.fn((input: unknown) => sent.push(input)),
				};
				google.sessions.push(session);
				return session;
			},
		};
	},
}));

/** The session opened `index`-th, which the test fails without. */
function readSession(index: number): FakeSession {
	const session = google.sessions.at(index);
	if (session === undefined) throw new Error(`No session ${index}`);
	return session;
}

/** 100 ms of silence at 16 kHz: exactly one chunk for the model. */
function buildFrame(): AudioFrame {
	return new AudioFrame(new Int16Array(1_600), 16_000, 1, 1_600);
}

/** Lets everything ready to run, run. */
async function settle(): Promise<void> {
	await vi.advanceTimersByTimeAsync(1);
}

/** A stream of the fake model, and the events it has given so far. */
async function startListening(captions = true) {
	const heard: stt.SpeechEvent[] = [];
	const owner = new GeminiSTT({ key: "key", locale: "ar", captions });
	const failed = vi.fn();
	owner.on("error", failed);
	const stream = owner.stream();
	void (async () => {
		for await (const event of stream) heard.push(event);
	})();
	await settle();
	return { owner, stream, heard, failed };
}

/** What an event says, in short: its type and text. */
function summarizeEvents(heard: stt.SpeechEvent[]) {
	return heard.map((event) => [event.type, event.alternatives?.[0].text]);
}

beforeEach(() => {
	vi.useFakeTimers();
	google.clients.length = 0;
	google.sessions.length = 0;
	google.failures.length = 0;
});

afterEach(() => {
	vi.useRealTimers();
});

describe("GeminiSTT", () => {
	it("names itself, and refuses to transcribe a clip", async () => {
		const { owner, stream } = await startListening();
		expect(owner.model).toBe(TRANSCRIBE_MODEL);
		expect(owner.provider).toBe("Google");
		await expect(owner.recognize(buildFrame())).rejects.toThrow("only streams");
		stream.close();
	});

	it("opens its sessions on Vertex AI, under our project, on its key", async () => {
		const { stream } = await startListening();

		expect(google.clients).toEqual([
			{ vertexai: true, apiKey: "key", project: "xhire-511113", location: "global" },
		]);
		stream.close();
	});

	it("asks for the call's languages, in text, and names no terms to expect", async () => {
		const { stream } = await startListening();
		expect(readSession(0).config).toMatchObject({
			responseModalities: ["TEXT"],
			inputAudioTranscription: { languageCodes: ["ar-EG", "en-US"], mode: "SMART" },
			realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 500 } },
		});
		stream.close();
	});

	it("sends the audio in 16 kHz PCM", async () => {
		const { stream } = await startListening();
		stream.pushFrame(buildFrame());
		await settle();
		expect(readSession(0).sent).toEqual([
			{ audio: { data: expect.any(String), mimeType: "audio/pcm;rate=16000" } },
		]);
		stream.close();
	});

	it("gives partials and a final transcript, marking where speech starts and ends", async () => {
		const { stream, heard } = await startListening();
		const { onmessage } = readSession(0).callbacks;
		onmessage({ serverContent: { interimInputTranscription: { text: "انا" } } });
		onmessage({ serverContent: { interimInputTranscription: { text: "انا" } } });
		onmessage({ serverContent: { interimInputTranscription: { text: "" } } });
		onmessage({ serverContent: { interimInputTranscription: { text: "انا اشتغلت" } } });
		onmessage({
			serverContent: { inputTranscription: { text: "أنا اشتغلت." }, generationComplete: true },
		});
		await settle();
		expect(summarizeEvents(heard)).toEqual([
			[stt.SpeechEventType.START_OF_SPEECH, undefined],
			[stt.SpeechEventType.INTERIM_TRANSCRIPT, "انا"],
			[stt.SpeechEventType.INTERIM_TRANSCRIPT, "انا اشتغلت"],
			[stt.SpeechEventType.FINAL_TRANSCRIPT, "أنا اشتغلت."],
			[stt.SpeechEventType.END_OF_SPEECH, undefined],
		]);
		stream.close();
	});

	it("starts speech at a final transcript that had no partial", async () => {
		const { stream, heard } = await startListening();
		readSession(0).callbacks.onmessage({ serverContent: { inputTranscription: { text: "آه." } } });
		await settle();
		expect(summarizeEvents(heard)).toEqual([
			[stt.SpeechEventType.START_OF_SPEECH, undefined],
			[stt.SpeechEventType.FINAL_TRANSCRIPT, "آه."],
		]);
		stream.close();
	});

	it("lets go of what says nothing: other messages, an empty final, an end with no start", async () => {
		const { stream, heard } = await startListening();
		const { onmessage } = readSession(0).callbacks;
		onmessage({ setupComplete: {} });
		onmessage({ serverContent: { inputTranscription: { text: "" } } });
		onmessage({ serverContent: { turnComplete: true } });
		await settle();
		expect(heard).toEqual([]);
		stream.close();
	});

	it("gives nothing once the stream is over", async () => {
		const { stream, heard } = await startListening();
		stream.close();
		await settle();
		const before = heard.length;
		readSession(0).callbacks.onmessage({
			serverContent: { interimInputTranscription: { text: "متأخر" } },
		});
		await settle();
		expect(heard).toHaveLength(before);
	});

	it("reports the audio it listened to every 5 seconds, and the rest as it ends", async () => {
		const { stream, heard } = await startListening();
		for (let index = 0; index < 51; index += 1) stream.pushFrame(buildFrame());
		await settle();
		stream.endInput();
		await settle();
		const reported = heard
			.filter((event) => event.type === stt.SpeechEventType.RECOGNITION_USAGE)
			.map((event) => event.recognitionUsage?.audioDuration);
		expect(reported).toHaveLength(2);
		expect(reported.at(0)).toBeCloseTo(5);
		expect(reported.at(1)).toBeCloseTo(0.1);
		expect(readSession(0).close).toHaveBeenCalled();
	});

	it("ignores a flush, and reports nothing for no audio", async () => {
		const { stream, heard } = await startListening();
		stream.flush();
		await settle();
		stream.endInput();
		await settle();
		expect(heard).toEqual([]);
	});

	it("opens the next session before the 10 minutes, the last told to finish", async () => {
		const { stream } = await startListening();
		await vi.advanceTimersByTimeAsync(9 * 60_000);
		stream.pushFrame(buildFrame());
		await settle();
		expect(google.sessions).toHaveLength(2);
		expect(readSession(0).sendRealtimeInput).toHaveBeenCalledWith({ audioStreamEnd: true });
		expect(readSession(0).close).not.toHaveBeenCalled();
		expect(readSession(1).sent).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(5_000);
		expect(readSession(0).close).toHaveBeenCalled();
		stream.close();
	});

	it("opens anew when a session drops, the audio going on to the next", async () => {
		const { stream } = await startListening();
		readSession(0).callbacks.onerror({ message: "boom" });
		readSession(0).callbacks.onclose({ code: 1011, reason: "gone" });
		stream.pushFrame(buildFrame());
		await vi.advanceTimersByTimeAsync(3_000);
		stream.pushFrame(buildFrame());
		await settle();
		expect(google.sessions).toHaveLength(2);
		expect(readSession(1).sent).toHaveLength(1);
		stream.close();
	});

	it("opens anew when sending fails", async () => {
		const { stream } = await startListening();
		readSession(0).sendRealtimeInput.mockImplementationOnce(() => {
			throw new Error("socket closed");
		});
		stream.pushFrame(buildFrame());
		await vi.advanceTimersByTimeAsync(3_000);
		expect(google.sessions).toHaveLength(2);
		stream.close();
	});

	it("as captions, keeps trying for as long as it cannot connect", async () => {
		google.failures.push(...Array.from({ length: 8 }, () => new Error("down")));
		const { stream, failed } = await startListening(true);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(failed).not.toHaveBeenCalled();
		expect(google.sessions).toHaveLength(1);
		stream.close();
	});

	it("as a pipeline's ears, gives up as LiveKit's retries say", async () => {
		google.failures.push(...Array.from({ length: 8 }, () => new Error("down")));
		const { stream, failed } = await startListening(false);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(failed).toHaveBeenCalled();
		expect(failed.mock.calls.at(0)?.at(0).error).toBeInstanceOf(APIConnectionError);
		expect(google.sessions).toHaveLength(0);
		stream.close();
	});
});
