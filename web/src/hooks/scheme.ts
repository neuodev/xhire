"use client";

import { useSyncExternalStore } from "react";

import { toTheme } from "@/theme/config";

/** The colours a page is drawn in. */
type Scheme = "light" | "dark";

/** The device's colour preference, which the "system" theme follows. */
const DEVICE_DARK = "(prefers-color-scheme: dark)";

/** The page's theme as drawn: <html>'s data-theme, or the device's under "system". */
function readScheme(): Scheme {
	const theme = toTheme(document.documentElement.dataset.theme);
	if (theme !== "system") return theme;
	if (matchMedia(DEVICE_DARK).matches) return "dark";
	return "light";
}

/** Calls `changed` when <html>'s data-theme or the device's preference changes. */
function subscribe(changed: () => void): () => void {
	const device = matchMedia(DEVICE_DARK);
	device.addEventListener("change", changed);
	const observer = new MutationObserver(changed);
	observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
	return () => {
		device.removeEventListener("change", changed);
		observer.disconnect();
	};
}

/** The server knows no device preference, so it answers dark until the page takes over. */
function readServerScheme(): Scheme {
	return "dark";
}

/**
 * The colours the page is drawn in now, for what cannot read CSS tokens, such as a shader. It
 * follows the theme setting and, under "system", the device.
 */
export function useScheme(): Scheme {
	return useSyncExternalStore(subscribe, readScheme, readServerScheme);
}
