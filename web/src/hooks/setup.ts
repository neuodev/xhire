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
