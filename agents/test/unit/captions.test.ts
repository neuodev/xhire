import { EventEmitter } from "node:events";
import { AgentSessionEventTypes, normalizeLanguage, stt, voice } from "@livekit/agents";
import { AudioFrame, ParticipantKind, Room, TrackSource } from "@livekit/rtc-node";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { captionCall } from "@/captions";

/** The fake room's state: who is in it, and the audio each microphone gives. */
const fake = vi.hoisted(
	(): {
		participants: Map<string, unknown>;
		audio: unknown[];
		failing: boolean;
	} => ({
		participants: new Map(),
		audio: [],
		failing: false,
	}),
);

vi.mock("@livekit/rtc-node", async (importOriginal) => {
	const { EventEmitter: Emitter } = await import("node:events");
	return {
		...(await importOriginal<typeof import("@livekit/rtc-node")>()),
		Room: class extends Emitter {
			remoteParticipants = fake.participants;
		},
		AudioStream: class {
			async *[Symbol.asyncIterator]() {
				if (fake.failing) throw new Error("track ended");
				yield* fake.audio;
			}
		},
	};
});

/** A stream the test says things through, keeping the audio it is sent. */
class FakeStream extends stt.SpeechStream {
	label = "fake.SpeechStream";
	heard: AudioFrame[] = [];

	override pushFrame(frame: AudioFrame): void {
		this.heard.push(frame);
	}

	/** Runs until the stream closes: LiveKit closes what it gives once this ends. */
	protected override async run(): Promise<void> {
		for await (const _ of this.input);
	}

	say(event: stt.SpeechEvent): void {
		this.queue.put(event);
	}
}

/** A speech-to-text whose one stream is `made`. */
class FakeSTT extends stt.STT {
	label = "fake.STT";
	made = new FakeStream(this);

	constructor() {
		super({ streaming: true, interimResults: true });
	}

	protected override async _recognize(): Promise<stt.SpeechEvent> {
		throw new Error("streams only");
	}

	override stream(): stt.SpeechStream {
		return this.made;
	}
}

/** A transcript event from the speech-to-text. */
function transcript(type: stt.SpeechEventType, text: string): stt.SpeechEvent {
	const language = normalizeLanguage("ar");
	return { type, alternatives: [{ language, text, startTime: 0, endTime: 0, confidence: 1 }] };
}

/** Lets everything ready to run, run. */
async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 5));
}

/** A call being captioned, and the captions it has given. */
function captioned() {
	const room = new Room();
	const session = new voice.AgentSession({});
	const model = new FakeSTT();
	const captions: string[] = [];
	session.on(AgentSessionEventTypes.UserInputTranscribed, ({ isFinal, transcript: text }) => {
		if (!isFinal) captions.push(text);
	});
	const stop = captionCall({ room, session, model });
	const stream = model.made;
	return { room, session, stream, captions, stop };
}

const MIC = { source: TrackSource.SOURCE_MICROPHONE };
const CANDIDATE = { kind: ParticipantKind.STANDARD };

/** A track subscribed to in the room, the way LiveKit tells of one. */
function subscribed(room: Room, publication: unknown, participant: unknown): void {
	EventEmitter.prototype.emit.call(room, "trackSubscribed", {}, publication, participant);
}

beforeEach(() => {
	fake.participants.clear();
	fake.audio.length = 0;
	fake.failing = false;
});

describe("captionCall", () => {
	it("captions what is being said, as it is said", async () => {
		const { stream, captions, stop } = captioned();
		stream.say({ type: stt.SpeechEventType.START_OF_SPEECH });
		stream.say(transcript(stt.SpeechEventType.INTERIM_TRANSCRIPT, "انا"));
		stream.say(transcript(stt.SpeechEventType.INTERIM_TRANSCRIPT, "انا هنا"));
		await settle();
		expect(captions).toEqual(["انا", "انا هنا"]);
		stop();
	});

	it("keeps what was said before a pause in the caption", async () => {
		const { stream, captions, stop } = captioned();
		stream.say(transcript(stt.SpeechEventType.FINAL_TRANSCRIPT, "أنا."));
		stream.say({ type: stt.SpeechEventType.END_OF_SPEECH });
		stream.say(transcript(stt.SpeechEventType.INTERIM_TRANSCRIPT, "هنا"));
		await settle();
		expect(captions).toEqual(["أنا.", "أنا. هنا"]);
		stop();
	});

	it("starts anew once the model's own transcript has come", async () => {
		const { session, stream, captions, stop } = captioned();
		stream.say(transcript(stt.SpeechEventType.FINAL_TRANSCRIPT, "أنا."));
		stream.say({ type: stt.SpeechEventType.END_OF_SPEECH });
		await settle();
		session.emit(
			AgentSessionEventTypes.UserInputTranscribed,
			voice.createUserInputTranscribedEvent({ transcript: "أنا.", isFinal: true }),
		);
		stream.say(transcript(stt.SpeechEventType.INTERIM_TRANSCRIPT, "هنا"));
		await settle();
		expect(captions).toEqual(["أنا.", "هنا"]);
		stop();
	});

	it("shows nothing more of a sentence the model's transcript has covered", async () => {
		const { session, stream, captions, stop } = captioned();
		stream.say({ type: stt.SpeechEventType.START_OF_SPEECH });
		await settle();
		session.emit(
			AgentSessionEventTypes.UserInputTranscribed,
			voice.createUserInputTranscribedEvent({ transcript: "أنا هنا.", isFinal: true }),
		);
		stream.say(transcript(stt.SpeechEventType.INTERIM_TRANSCRIPT, "أنا هنا"));
		stream.say(transcript(stt.SpeechEventType.FINAL_TRANSCRIPT, "أنا هنا."));
		stream.say({ type: stt.SpeechEventType.END_OF_SPEECH });
		stream.say(transcript(stt.SpeechEventType.INTERIM_TRANSCRIPT, "تاني"));
		await settle();
		expect(captions).toEqual(["تاني"]);
		stop();
	});

	it("listens to a candidate's microphone as it is subscribed to", async () => {
		const frame = new AudioFrame(new Int16Array(160), 16_000, 1, 160);
		fake.audio.push(frame);
		const { room, stream, stop } = captioned();
		subscribed(room, MIC, CANDIDATE);
		await settle();
		expect(stream.heard).toEqual([frame]);
		stop();
	});

	it("listens to the microphone already there as it starts", async () => {
		const frame = new AudioFrame(new Int16Array(160), 16_000, 1, 160);
		fake.audio.push(frame);
		fake.participants.set("candidate", {
			...CANDIDATE,
			trackPublications: new Map([
				["camera", { source: TrackSource.SOURCE_CAMERA }],
				["mic", { ...MIC, track: {} }],
			]),
		});
		const { stream, stop } = captioned();
		await settle();
		expect(stream.heard).toEqual([frame]);
		stop();
	});

	it("does not listen to a camera, or to an agent's microphone", async () => {
		fake.audio.push(new AudioFrame(new Int16Array(160), 16_000, 1, 160));
		const { room, stream, stop } = captioned();
		subscribed(room, { source: TrackSource.SOURCE_CAMERA }, CANDIDATE);
		subscribed(room, MIC, { kind: ParticipantKind.AGENT });
		await settle();
		expect(stream.heard).toEqual([]);
		stop();
	});

	it("carries on when a microphone stops, or the captions fail", async () => {
		fake.failing = true;
		const { room, stream, stop } = captioned();
		subscribed(room, MIC, CANDIDATE);
		await settle();
		expect(stream.heard).toEqual([]);
		stop();
		await settle();
	});

	it("stops listening to new microphones and closes the stream once stopped", async () => {
		fake.audio.push(new AudioFrame(new Int16Array(160), 16_000, 1, 160));
		const { room, stream, stop } = captioned();
		stop();
		subscribed(room, MIC, CANDIDATE);
		await settle();
		expect(stream.heard).toEqual([]);
	});
});
