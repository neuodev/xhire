import {
	AudioTranscriptionConfigMode,
	type LiveServerMessage,
	Modality,
	type Session,
} from "@google/genai";
import {
	APIConnectionError,
	AudioByteStream,
	type AudioBuffer as CallAudio,
	DEFAULT_API_CONNECT_OPTIONS,
	log,
	normalizeLanguage,
	stt,
} from "@livekit/agents";
import type { AudioFrame } from "@livekit/rtc-node";
import { type Locale, safe } from "@xhire/common";

import { buildVertexClient } from "@/vertex";

/**
 * Google's speech-to-text, on Vertex AI (vertex.ts), for LiveKit, whose Google plugin has none for it. It
 * opens a Live session on the model, sends it the candidate's audio as it comes, and gives LiveKit
 * what comes back: a partial transcript about every 0.5 s while they speak, and the final one once
 * they pause (ai.google.dev/gemini-api/docs/live-api/live-transcribe, checked 2026-11-02).
 *
 *   partials  "انا اشتغلت" → "انا اشتغلت على النظام"   each replaces the one before
 *   final     "أنا اشتغلت على النظام."                 the next partial starts anew
 */

/** The model, as Vertex AI and the Gemini API both name it. */
export const TRANSCRIBE_MODEL = "gemini-3.5-transcribe-live";

/** What the model takes: 16 kHz, in chunks of 100 ms, 16,000 × 0.1 = 1,600 samples each. */
const SAMPLE_RATE = 16_000;
const CHUNK_SAMPLES = 1_600;

/** The audio format, as the Live API names it. */
const AUDIO_TYPE = `audio/pcm;rate=${SAMPLE_RATE}`;

/**
 * Silence that ends what was said, in ms, and sends the final transcript. Within the 500 to 800 ms
 * Google recommends, at the short end: a pipeline's turn waits on that final transcript.
 */
const SILENCE_MS = 500;

/**
 * How long a session runs before the next one takes over, in ms: 9 minutes, under the 10 Google
 * allows one, as an interview runs for 15.
 */
const SESSION_MS = 9 * 60_000;

/** How long a session replaced has to send its last final transcript before it closes, in ms. */
const DRAIN_MS = 5_000;

/** Samples between two reports of what was listened to, a row of usage each: 16,000 × 5 s. */
const USAGE_SAMPLES = SAMPLE_RATE * 5;

/**
 * How the model writes what it hears. A candidate can say any term, so it is given no list of them,
 * and SMART is what keeps them without one; on the same Arabic sentence with three English terms:
 *   VERBATIM (Google's default)  "فقررنا نغير الـ ونستخدم"          the terms left out
 *   SMART                        "فقررنا نغير الأركيتكتشر ونستخدم"  the terms kept, at times in Arabic letters
 * It also takes out filler words and false starts.
 */
const TRANSCRIPT_MODE = AudioTranscriptionConfigMode.SMART;

/** The languages a call is heard in, as hints: Arabic calls keep their English terms too. */
const LANGUAGE_CODES_BY_LOCALE: Record<Locale, string[]> = {
	ar: ["ar-EG", "en-US"],
	en: ["en-US"],
};

/** How a call is transcribed. */
export type TranscribeOptions = {
	/** Our Vertex AI key (config.vertex). */
	key: string;
	locale: Locale;
	/**
	 * Whether a call goes on without it: on a speech-to-speech model, which hears by itself, it is
	 * only the captions, so it keeps trying for as long as it fails. In a pipeline it is the agent's
	 * ears: it gives up as LiveKit's retries say, and the call ends with it.
	 */
	captions: boolean;
};

/** The model as a LiveKit speech-to-text: it streams, and does not transcribe a clip. */
export class GeminiSTT extends stt.STT {
	label = "gemini.STT";

	constructor(private readonly options: TranscribeOptions) {
		super({ streaming: true, interimResults: true });
	}

	override get model(): string {
		return TRANSCRIBE_MODEL;
	}

	override get provider(): string {
		return "Google";
	}

	protected override async _recognize(_audio: CallAudio): Promise<stt.SpeechEvent> {
		throw new Error(`${TRANSCRIBE_MODEL} only streams`);
	}

	override stream(): stt.SpeechStream {
		const retries = DEFAULT_API_CONNECT_OPTIONS.maxRetry;
		return new GeminiStream(this, this.options, {
			...DEFAULT_API_CONNECT_OPTIONS,
			maxRetry: this.options.captions ? Number.POSITIVE_INFINITY : retries,
		});
	}
}

/** A session on the model: `dropped` once it closed by itself, and when it opened, in ms. */
type Link = { session: Session; opened: number; dropped(): boolean };

/**
 * One stream of the candidate's audio. LiveKit runs `run` again when it throws, for as many retries
 * as it was given, so a session that drops opens anew; the audio waits in the input until it has.
 */
class GeminiStream extends stt.SpeechStream {
	label = "gemini.SpeechStream";

	/** Whether LiveKit was told speech started and not yet that it ended. */
	private speaking = false;
	/** The last partial given, as the model often repeats one. */
	private shown = "";
	/** Samples of audio sent and not yet reported. */
	private unreported = 0;

	constructor(
		owner: GeminiSTT,
		private readonly options: TranscribeOptions,
		connOptions: typeof DEFAULT_API_CONNECT_OPTIONS,
	) {
		super(owner, SAMPLE_RATE, connOptions);
	}

	protected override async run(): Promise<void> {
		const chunks = new AudioByteStream(SAMPLE_RATE, 1, CHUNK_SAMPLES);
		let link = await this.open();
		for (;;) {
			const next = await this.input.next();
			if (next.done) break;
			if (typeof next.value === "symbol") continue;
			if (link.dropped()) throw new APIConnectionError({ message: "transcription dropped" });
			link = await this.rotateIfDue(link);
			this.send(link, chunks.write(next.value.data));
		}
		this.report();
		link.session.close();
	}

	/** Opens a session on the model, whose messages come to `handleMessage` until it closes. */
	private async open(): Promise<Link> {
		let dropped = false;
		const ai = buildVertexClient(this.options.key);
		const opening = await safe(
			ai.live.connect({
				model: TRANSCRIBE_MODEL,
				config: {
					responseModalities: [Modality.TEXT],
					inputAudioTranscription: {
						languageCodes: LANGUAGE_CODES_BY_LOCALE[this.options.locale],
						mode: TRANSCRIPT_MODE,
					},
					realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: SILENCE_MS } },
				},
				callbacks: {
					onmessage: (message) => this.handleMessage(message),
					onerror: ({ message }) => log().warn({ message }, "transcription failed"),
					onclose: ({ code, reason }) => {
						dropped = true;
						log().info({ code, reason }, "transcription closed");
					},
				},
			}),
		);
		if (opening.errored())
			throw new APIConnectionError({ message: `transcription: ${opening.error().message}` });
		return { session: opening.unwrap(), opened: Date.now(), dropped: () => dropped };
	}

	/**
	 * The session to send to: this one, or the next once this one has run for SESSION_MS. The audio
	 * goes on to the next as this one is told it ended, which has it finalize what it heard, so no
	 * words are lost or said twice, and a sentence split only where the sessions meet.
	 */
	private async rotateIfDue(link: Link): Promise<Link> {
		if (Date.now() - link.opened < SESSION_MS) return link;
		safe(() => link.session.sendRealtimeInput({ audioStreamEnd: true }));
		setTimeout(() => link.session.close(), DRAIN_MS);
		return this.open();
	}

	/** Sends audio, reporting what it adds up to. A send that fails means the session is gone. */
	private send(link: Link, frames: AudioFrame[]): void {
		for (const frame of frames) {
			const data = Buffer.from(
				frame.data.buffer,
				frame.data.byteOffset,
				frame.data.byteLength,
			).toString("base64");
			const sent = safe(() =>
				link.session.sendRealtimeInput({ audio: { data, mimeType: AUDIO_TYPE } }),
			);
			if (sent.errored()) throw new APIConnectionError({ message: "transcription send failed" });
			this.unreported += frame.samplesPerChannel;
			if (this.unreported >= USAGE_SAMPLES) this.report();
		}
	}

	/** Reports the audio not yet reported, if any: LiveKit makes a usage metric of it. */
	private report(): void {
		if (this.unreported === 0) return;
		this.queue.put({
			type: stt.SpeechEventType.RECOGNITION_USAGE,
			recognitionUsage: { audioDuration: this.unreported / SAMPLE_RATE },
		});
		this.unreported = 0;
	}

	/**
	 * What came back, for LiveKit. Nothing once the stream is over, as a session being replaced may
	 * still send its last words after it:
	 *   { interimInputTranscription: { text } } → that partial
	 *   { inputTranscription: { text } }        → that final transcript
	 *   { generationComplete: true }            → speech ended
	 */
	private handleMessage({ serverContent: content }: LiveServerMessage): void {
		if (content === undefined || this.queue.closed) return;
		this.emitPartial(content.interimInputTranscription?.text);
		this.emitFinal(content.inputTranscription?.text);
		if (content.generationComplete === true || content.turnComplete === true) this.emitSpeechEnd();
	}

	/** Gives a partial, unless it is empty or the same as the last. */
	private emitPartial(text: string | undefined): void {
		if (text === undefined || text === "" || text === this.shown) return;
		this.shown = text;
		this.emitSpeechStart();
		this.emitTranscript(stt.SpeechEventType.INTERIM_TRANSCRIPT, text);
	}

	/** Gives a final transcript, unless it is empty. The next partial is a new sentence's. */
	private emitFinal(text: string | undefined): void {
		if (text === undefined || text === "") return;
		this.shown = "";
		this.emitSpeechStart();
		this.emitTranscript(stt.SpeechEventType.FINAL_TRANSCRIPT, text);
	}

	/** Tells LiveKit speech started, the first time since it last ended. */
	private emitSpeechStart(): void {
		if (this.speaking) return;
		this.speaking = true;
		this.queue.put({ type: stt.SpeechEventType.START_OF_SPEECH });
	}

	/** Tells LiveKit speech ended, if it had started. */
	private emitSpeechEnd(): void {
		if (!this.speaking) return;
		this.speaking = false;
		this.queue.put({ type: stt.SpeechEventType.END_OF_SPEECH });
	}

	/** A transcript as LiveKit takes it. The model gives no timings or confidence, so none are said. */
	private emitTranscript(
		type: stt.SpeechEventType.INTERIM_TRANSCRIPT | stt.SpeechEventType.FINAL_TRANSCRIPT,
		text: string,
	): void {
		const language = normalizeLanguage(this.options.locale);
		this.queue.put({
			type,
			alternatives: [{ language, text, startTime: 0, endTime: 0, confidence: 1 }],
		});
	}
}
