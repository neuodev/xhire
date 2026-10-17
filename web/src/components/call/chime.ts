import { safePromise } from "@xhire/common";

/** The chime's two notes, in hertz: E5 then A5. */
const NOTES_HZ = [659, 880];

/** How long each note rings, in seconds. */
const NOTE_SECONDS = 0.25;

/** How long each note takes to reach full volume, in seconds, so it starts without a click. */
const ATTACK_SECONDS = 0.01;

/** The chime's peak volume, from 0 to 1. */
const PEAK = 0.2;

/** The quietest volume an exponential fade can reach; it cannot reach 0. */
const SILENT = 0.0001;

/**
 * Plays a short two-note chime on `speaker`, a device id, or the default one without it. It goes
 * through an audio element, since only media elements pick a speaker in every browser we support.
 * Example: the second note starts 0.25 s in, and the chime ends at 0.5 s.
 */
export async function chime(speaker: string | undefined): Promise<void> {
	const context = new AudioContext();
	const output = context.createMediaStreamDestination();
	const audio = new Audio();
	audio.srcObject = output.stream;
	// A speaker the browser cannot pick leaves the default one.
	if (speaker !== undefined) await safePromise(audio.setSinkId(speaker));
	// Scheduled once the element plays, so a slow speaker does not swallow the first note.
	const playing = await safePromise(audio.play());
	if (playing.errored()) return void context.close();
	const notes = NOTES_HZ.map((hz, index) =>
		note({ context, output, hz, at: context.currentTime + index * NOTE_SECONDS }),
	);
	notes.at(-1)?.addEventListener("ended", () => void context.close());
}

/** Schedules one note: a quick rise, then a fade to silence. */
function note({
	context,
	output,
	hz,
	at,
}: {
	context: AudioContext;
	output: AudioNode;
	hz: number;
	at: number;
}): OscillatorNode {
	const oscillator = new OscillatorNode(context, { frequency: hz });
	const volume = new GainNode(context, { gain: 0 });
	volume.gain.setValueAtTime(0, at);
	volume.gain.linearRampToValueAtTime(PEAK, at + ATTACK_SECONDS);
	volume.gain.exponentialRampToValueAtTime(SILENT, at + NOTE_SECONDS);
	oscillator.connect(volume).connect(output);
	oscillator.start(at);
	oscillator.stop(at + NOTE_SECONDS);
	return oscillator;
}
