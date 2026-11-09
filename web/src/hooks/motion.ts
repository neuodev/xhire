"use client";

import { useSyncExternalStore } from "react";

/** The device's setting for less motion. */
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** Calls `changed` when the setting changes. */
function subscribe(changed: () => void): () => void {
	const query = matchMedia(REDUCED_MOTION);
	query.addEventListener("change", changed);
	return () => query.removeEventListener("change", changed);
}

/** Whether the setting is on now. */
function readReduced(): boolean {
	return matchMedia(REDUCED_MOTION).matches;
}

/** The server cannot know the setting, so it draws as if off until the page takes over. */
function readServerReduced(): boolean {
	return false;
}

/** Whether this visitor asked for less motion, for animation that CSS cannot turn off. */
export function useReducedMotion(): boolean {
	return useSyncExternalStore(subscribe, readReduced, readServerReduced);
}
