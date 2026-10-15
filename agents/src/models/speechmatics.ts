/**
 * Speechmatics' real-time speech-to-text as a LiveKit STT, on Speechmatics' official client.
 * LiveKit has no Speechmatics plugin for Node, so this class hands the client's transcripts to
 * LiveKit. LiveKit's turn detector decides when the user has finished.
 *
 * A connection:
 *
 *   1. gets a temporary key, so our API key never travels in a URL
 *   2. starts recognition
 *   3. streams the call's audio up and hands each transcript to LiveKit
 *   4. ends the recognition once the call's audio ends
 *
 * Any failure is retried by LiveKit with a new connection, up to its retry limit. A dropped
 * connection fails the next audio chunk sent, so it is retried within milliseconds.
 */
import {
	APIConnectionError,
	type APIConnectOptions,
	asLanguageCode,
	log,
	stt,
} from "@livekit/agents";
import { createSpeechmaticsJWT } from "@speechmatics/auth";
import {
	RealtimeClient,
	type RealtimeServerMessage,
	type RecognitionResult,
} from "@speechmatics/real-time-client";
import { type Locale, safeAsync } from "@xhire/common";

/** Speechmatics' most accurate real-time model. */
const MODEL = "enhanced";

/** Sample rate, in Hz, of the mono 16-bit PCM sent. */
const SAMPLE_RATE = 16_000;

/** Seconds Speechmatics may wait before finalising words; its minimum, for quick replies. */
const MAX_DELAY_S = 0.7;

/**
 * Seconds of silence after which Speechmatics finalises every word it still holds: under the
 * 0.55 s Silero waits before LiveKit ends the turn, so the turn gets the whole sentence. Say
 * "مش عارف" and stop: "عارف" is final at 0.3 s, not after the turn ends as a turn of its own.
 */
const SILENCE_TRIGGER_S = 0.3;

/** Language pack per locale; Arabic's is bilingual, so candidates can mix in English. */
const LANGUAGES = { ar: "ar_en", en: "en" } as const satisfies Record<Locale, string>;

/** What a connection needs: our API key and the call's locale. */
type Options = { apiKey: string; locale: Locale };

/**
 * The mean confidence, 0 to 1, of a transcript's words; 0 when none is scored.
 *
 * @example
 * confidence([{ alternatives: [{ confidence: 0.9 }] }, { alternatives: [{ confidence: 0.7 }] }]) // 0.8
 * confidence([{ alternatives: [] }]) // 0
 */
function confidence(results: RecognitionResult[]): number {
	const scores = results
		.map((result) => result.alternatives?.at(0)?.confidence)
		.filter((score) => score !== undefined);
	if (scores.length === 0) return 0;
	return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/** Speechmatics' Enhanced model, e.g. `new STT({ apiKey, locale: "ar" })`. */
export class STT extends stt.STT {
	/** The name LiveKit logs and reports metrics under. */
	label = "speechmatics.STT";
	/** Handed to every stream this STT opens. */
	private readonly opts: Options;

	/** Streams only, with interim transcripts while the user speaks. */
	constructor(opts: Options) {
		super({ streaming: true, interimResults: true });
		this.opts = opts;
	}

	/** The model, for LiveKit's metrics. */
	get model(): string {
		return MODEL;
	}

	/** The provider, for LiveKit's metrics. */
	get provider(): string {
		return "Speechmatics";
	}

	/** One-shot recognition, which a live call never needs. */
	protected async _recognize(): Promise<stt.SpeechEvent> {
		throw new Error("Speechmatics runs as a stream only");
	}

	/** Opens one call's transcription. */
	stream(options?: { connOptions?: APIConnectOptions }): SpeechStream {
		return new SpeechStream(this, this.opts, options?.connOptions);
	}
}

/** One call's transcription; LiveKit runs it again on each retry. */
class SpeechStream extends stt.SpeechStream {
	/** The name LiveKit logs this stream under. */
	label = "speechmatics.SpeechStream";
	/** Our API key and the call's locale. */
	private readonly opts: Options;

	/** Takes LiveKit's connection options, or its defaults when the caller sets none. */
	constructor(owner: STT, opts: Options, connOptions?: APIConnectOptions) {
		super(owner, SAMPLE_RATE, connOptions);
		this.opts = opts;
	}

	/** One connection; any failure becomes an error LiveKit retries. */
	protected async run(): Promise<void> {
		const result = await safeAsync(() => this.transcribe());
		if (!result.errored()) return;
		throw new APIConnectionError({ message: `Speechmatics failed: ${result.error().message}` });
	}

	/** Connects, streams the call's audio, and ends the recognition once the audio ends. */
	private async transcribe(): Promise<void> {
		// Temporary step logs, to find where a stuck call stops.
		log().info("speechmatics: requesting key");
		// Both default to Speechmatics' EU region, so the key fits the endpoint.
		const key = await createSpeechmaticsJWT({ type: "rt", apiKey: this.opts.apiKey });
		log().info("speechmatics: key received");
		const client = new RealtimeClient();
		client.addEventListener("receiveMessage", ({ data }) => this.queueTranscript(data));
		client.addEventListener("receiveMessage", ({ data }) => {
			if (data.message === "EndOfUtterance") log().info("speechmatics: end of utterance");
		});
		await client.start(key, {
			audio_format: { type: "raw", encoding: "pcm_s16le", sample_rate: SAMPLE_RATE },
			transcription_config: {
				language: LANGUAGES[this.opts.locale],
				model: MODEL,
				enable_partials: true,
				max_delay: MAX_DELAY_S,
				conversation_config: { end_of_utterance_silence_trigger: SILENCE_TRIGGER_S },
			},
		});
		log().info("speechmatics: recognition started");
		let sentAudio = false;
		for await (const frame of this.input) {
			if (frame === SpeechStream.FLUSH_SENTINEL) continue;
			client.sendAudio(frame.data);
			if (!sentAudio) log().info("speechmatics: first audio sent");
			sentAudio = true;
		}
		log().info("speechmatics: audio ended, stopping recognition");
		await client.stopRecognition();
		log().info("speechmatics: recognition stopped");
	}

	/** Hands a transcript, interim or final, to LiveKit; other messages and empty ones are skipped. */
	private queueTranscript(message: RealtimeServerMessage): void {
		if (message.message !== "AddPartialTranscript" && message.message !== "AddTranscript") return;
		const text = message.metadata.transcript.trim();
		if (!text || this.queue.closed) return;
		const final = message.message === "AddTranscript";
		this.queue.put({
			type: final ? stt.SpeechEventType.FINAL_TRANSCRIPT : stt.SpeechEventType.INTERIM_TRANSCRIPT,
			alternatives: [
				{
					text,
					language: asLanguageCode(this.opts.locale),
					startTime: message.metadata.start_time + this.startTimeOffset,
					endTime: message.metadata.end_time + this.startTimeOffset,
					confidence: confidence(message.results),
				},
			],
		});
	}
}
