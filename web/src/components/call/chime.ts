import { safePromise } from "@xhire/common";

/** The speaker test: E5 then A5, a quarter second each. */
const CHIME = "/call/chime.wav";

/**
 * Plays the chime on `speaker`, a device id, or the default one without it. Only media elements
 * pick a speaker in every browser we support.
 */
export async function chime(speaker: string | undefined): Promise<void> {
	const audio = new Audio(CHIME);
	// A speaker the browser cannot pick leaves the default one.
	if (speaker !== undefined) await safePromise(audio.setSinkId(speaker));
	await safePromise(audio.play());
}
