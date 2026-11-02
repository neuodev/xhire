"use client";

import { DEFAULT_VOICE, VOICE_OPTIONS, type VoiceOption } from "@xhire/common";
import { useEffect, useState } from "react";

/** Where the browser keeps the voice setup picked, so a reload or another interview keeps it. */
const STORED_VOICE = "call-voice";

/**
 * The setup a stored id names; the default for none, or for one no longer offered:
 *   "realtime"  → OpenAI Realtime
 *   null, "old" → the default
 */
export function storedVoice(id: string | null): VoiceOption {
	const stored = VOICE_OPTIONS.find((option) => option.id === id);
	if (stored === undefined) return DEFAULT_VOICE;
	return stored;
}

/**
 * What choosing a model picks without listing its voices: the voice already picked, while it is
 * this model's; else the model's first, which is its default. Null-safe for a model with no options:
 *   picked gemini-3.8-live-kore, gemini-3.8-live's options → gemini-3.8-live-kore
 *   picked realtime-cedar, gemini-3.8-live's options       → gemini-3.8-live-puck
 *   picked realtime-cedar, no options                      → undefined
 */
export function modelVoice(
	options: readonly VoiceOption[],
	voice: VoiceOption,
): VoiceOption | undefined {
	const current = options.find((option) => option.id === voice.id);
	if (current !== undefined) return current;
	return options.at(0);
}

/**
 * The model's option with this voice and thinking, as the palette's panel marks them; undefined for a
 * pair it does not offer:
 *   puck, low  on gemini-3.8-live-extended-thinking → gemini-3.8-live-extended-thinking-puck-low
 *   puck, null on gemini-3.8-live                   → gemini-3.8-live-puck
 *   puck, low  on gemini-3.8-live                   → undefined
 */
export function markedVoice(
	options: readonly VoiceOption[],
	marked: { voice: string; thinking: string | null },
): VoiceOption | undefined {
	return options.find(
		(option) => option.voice?.name === marked.voice && option.thinking === marked.thinking,
	);
}

/**
 * The setup a call runs on and how to pick another, kept in the browser. It starts on the default,
 * as the server renders, and reads the browser once mounted, before anyone can join. Outside
 * development nothing is ever picked, as there is no palette, and the server ignores it
 * (server/calls.ts, voiceOf).
 */
export function useVoiceSetup(): [VoiceOption, (voice: VoiceOption) => void] {
	const [voice, setVoice] = useState(DEFAULT_VOICE);
	useEffect(() => setVoice(storedVoice(localStorage.getItem(STORED_VOICE))), []);
	/** Keeps the pick for next time, and uses it now. */
	function pick(picked: VoiceOption) {
		localStorage.setItem(STORED_VOICE, picked.id);
		setVoice(picked);
	}
	return [voice, pick];
}
