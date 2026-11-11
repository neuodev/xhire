"use client";

import { DEFAULT_SETUP, type VoiceSetup } from "@xhire/common";
import { useEffect, useState } from "react";

import { browserStorage } from "@/browser/storage";

/**
 * The setup a call runs on and how to pick another, kept in the browser. It starts on the default,
 * as the server renders, and reads the browser once mounted, before anyone can join; nothing kept,
 * or one that no longer parses, is the default. Outside development nothing is ever picked, as
 * there is no palette to open the voice dialog, and the server ignores it (server/calls.ts, chooseVoiceSetup).
 */
export function useVoiceSetup(): [VoiceSetup, (setup: VoiceSetup) => void] {
	const [setup, setSetup] = useState<VoiceSetup>(DEFAULT_SETUP);
	/** The setup kept, once mounted, in place of the default; none kept leaves the default. */
	useEffect(() => {
		const kept = browserStorage.voice.read();
		if (kept !== null) setSetup(kept);
	}, []);
	/** Keeps the pick for next time, so a reload or another interview keeps it, and uses it now. */
	function pick(picked: VoiceSetup) {
		browserStorage.voice.write(picked);
		setSetup(picked);
	}
	return [setup, pick];
}
