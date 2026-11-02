import { type AgentSession, AgentSessionEventTypes, log, stt, voice } from "@livekit/agents";
import {
	AudioStream,
	ParticipantKind,
	type RemoteParticipant,
	type RemoteTrack,
	type RemoteTrackPublication,
	type Room,
	RoomEvent,
	TrackSource,
} from "@livekit/rtc-node";
import { safeAsync } from "@xhire/common";

/**
 * Live captions for a call on a speech-to-speech model, whose own transcript of the candidate comes
 * too late to caption with. On 20 s of Arabic speech:
 *   gemini-3.8-live            → one transcript, 1.25 s after the speech ended
 *   gemini-3.5-transcribe-live → a partial transcript about every 0.5 s as the words are said
 *
 * It runs beside the session and never in it: a speech-to-text given to the session changes how the
 * session runs, while this only reads the candidate's microphone from the room, so if it fails the
 * call goes on as if it were not there. What it hears goes to the candidate's page the way the
 * model's own transcript does, as partial ones only. The model's transcript stays the one kept, and
 * replaces the caption when it comes.
 *
 *   caption  "انا اشتغلت"  → "انا اشتغلت على النظام"  → (the model's) "أنا اشتغلت على النظام."
 */

/** The audio speech-to-text is given: 16 kHz, one channel. */
const SAMPLE_RATE = 16_000;

/** Whether a track is what a candidate says: a person's microphone, not an agent's or a recording's. */
function isCandidateMic(
	publication: RemoteTrackPublication,
	participant: RemoteParticipant,
): boolean {
	return (
		publication.source === TrackSource.SOURCE_MICROPHONE &&
		participant.kind === ParticipantKind.STANDARD
	);
}

/**
 * Gives the session what speech-to-text heard, each caption whole, as each final transcript ends one
 * sentence and the next partial starts another:
 *
 *   partial "انا"  → "انا"
 *   final "أنا."   → "أنا."
 *   partial "هنا"  → "أنا. هنا"
 *
 * Once the model's own transcript has come it has the last word: a caption starts anew, and what is
 * left of the sentence it covers is not shown, or the page would show that sentence twice.
 */
async function showCaptions(session: AgentSession, stream: stt.SpeechStream): Promise<void> {
	let said = "";
	let speaking = false;
	let covered = false;

	session.on(AgentSessionEventTypes.UserInputTranscribed, ({ isFinal }) => {
		if (!isFinal) return;
		said = "";
		covered = speaking;
	});

	/** Shows a caption, unless the model's transcript has covered this sentence. */
	function show(text: string): void {
		if (covered) return;
		session.emit(
			AgentSessionEventTypes.UserInputTranscribed,
			voice.createUserInputTranscribedEvent({ transcript: text, isFinal: false }),
		);
	}

	for await (const event of stream) {
		const text = event.alternatives?.at(0)?.text;
		if (event.type === stt.SpeechEventType.START_OF_SPEECH) speaking = true;
		if (event.type === stt.SpeechEventType.END_OF_SPEECH) {
			speaking = false;
			covered = false;
		}
		if (text === undefined) continue;
		if (event.type === stt.SpeechEventType.INTERIM_TRANSCRIPT) show(`${said}${text}`);
		if (event.type === stt.SpeechEventType.FINAL_TRANSCRIPT && !covered) {
			show(`${said}${text}`);
			said = `${said}${text} `;
		}
	}
}

/**
 * Captions the call in `room` with `model`, from the candidate's microphone as it is there and as
 * it comes back after they turn it off. Returns what stops it.
 */
export function captionCall({
	room,
	session,
	model,
}: {
	room: Room;
	session: AgentSession;
	model: stt.STT;
}): () => void {
	const stream = model.stream();

	/** Sends a microphone's audio until it ends or the captions stop. */
	async function listen(track: RemoteTrack): Promise<void> {
		for await (const frame of new AudioStream(track, SAMPLE_RATE, 1)) {
			stream.pushFrame(frame);
		}
	}

	/** Listens to a track that is the candidate's microphone. Audio that stops is no one's concern. */
	function listenToMicrophone(
		track: RemoteTrack,
		publication: RemoteTrackPublication,
		participant: RemoteParticipant,
	): void {
		if (!isCandidateMic(publication, participant)) return;
		void safeAsync(() => listen(track)).then((listened) => {
			if (listened.errored()) log().info({ err: listened.error() }, "captions stopped listening");
		});
	}

	void safeAsync(() => showCaptions(session, stream)).then((captioned) => {
		if (captioned.errored()) log().warn({ err: captioned.error() }, "captions stopped");
	});
	room.on(RoomEvent.TrackSubscribed, listenToMicrophone);
	for (const participant of room.remoteParticipants.values()) {
		for (const publication of participant.trackPublications.values()) {
			if (publication.track !== undefined)
				listenToMicrophone(publication.track, publication, participant);
		}
	}
	return () => {
		room.off(RoomEvent.TrackSubscribed, listenToMicrophone);
		stream.close();
	};
}
