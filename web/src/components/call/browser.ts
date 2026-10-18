/**
 * The candidate's browser and system, read from the user agent, to pick the steps that unblock a
 * device. We support Chrome, Edge and Firefox on a computer. In-app browsers (WhatsApp, LinkedIn)
 * often cannot use the camera, so they count as unsupported even when built on Chrome. Phones and
 * tablets cannot join at all: calls there break too often.
 */

import { once } from "@xhire/common";

/** The browsers we support, in the order their marks are tried: Edge before Chrome, whose mark it carries too. */
const SUPPORTED = ["edge", "firefox", "chrome"] as const;

export type Browser = (typeof SUPPORTED)[number];

/** Each browser's mark in its user agent, and its name, in Latin script in both languages. */
const BROWSERS: Record<Browser, { mark: RegExp; name: string }> = {
	edge: { mark: /Edg(A|iOS)?\//, name: "Edge" },
	firefox: { mark: /Firefox\/|FxiOS\//, name: "Firefox" },
	chrome: { mark: /^(?!.*(OPR|SamsungBrowser|YaBrowser)\/).*(Chrome|CriOS)\//, name: "Chrome" },
};

/** The systems we tell apart, in the order tried: mobile first, as an iPhone says "like Mac OS X". */
const SYSTEMS = ["mobile", "macos", "windows"] as const;

/**
 * A phone or tablet, which cannot join; a computer system whose settings can block a browser from
 * the camera; or "other" for the rest.
 */
export type System = (typeof SYSTEMS)[number] | "other";

/** Each system's mark in the user agent. */
const SYSTEM_MARKS: Record<Exclude<System, "other">, RegExp> = {
	mobile: /iPhone|iPad|iPod|Android/,
	macos: /Macintosh|Mac OS X/,
	windows: /Windows/,
};

/** `browser` is null when we do not support it. */
export type Platform = { browser: Browser | null; system: System };

/** Marks of in-app browsers: Facebook, Instagram, LinkedIn, WhatsApp, TikTok, Snapchat, Android's WebView. */
const IN_APP = /FBAN|FBAV|Instagram|LinkedInApp|WhatsApp|TikTok|musical_ly|Snapchat|; wv\)/;

/** This page's platform, read once. In the browser only: the server has no navigator. */
export const platform = once(() => detect(navigator.userAgent));

/** The platform `userAgent` describes. */
export function detect(userAgent: string): Platform {
	return { browser: browser(userAgent), system: system(userAgent) };
}

/** The name we show for `browser`. */
export function browserName(browser: Browser): string {
	return BROWSERS[browser].name;
}

/** The supported browser `userAgent` names, or null. */
function browser(userAgent: string): Browser | null {
	if (IN_APP.test(userAgent)) return null;
	const found = SUPPORTED.find((supported) => BROWSERS[supported].mark.test(userAgent));
	if (found === undefined) return null;
	return found;
}

/** The system `userAgent` names. */
function system(userAgent: string): System {
	const found = SYSTEMS.find((candidate) => SYSTEM_MARKS[candidate].test(userAgent));
	if (found === undefined) return "other";
	return found;
}
