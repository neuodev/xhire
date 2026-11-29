/**
 * The browser and system a session's user agent names, for the settings' Sessions section to say
 * in the page's language (components/browsers.tsx). D1 keeps the user agent as the browser sent
 * it; only the names are read from it, each null when it names none we know:
 *   "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) … Chrome/131.0 Safari/537.36"
 *     → { browser: "chrome", system: "macos" }
 *   "curl/8.5.0" → { browser: null, system: null };  none → { browser: null, system: null }
 */

/** Each browser we name, by its id, as a page shows it: a product's name, the same in Arabic. */
export const BROWSER_NAME_BY_BROWSER = {
	edge: "Edge",
	opera: "Opera",
	firefox: "Firefox",
	chrome: "Chrome",
	safari: "Safari",
} as const;

/** Each system we name, by its id, as a page shows it. */
export const SYSTEM_NAME_BY_SYSTEM = {
	windows: "Windows",
	android: "Android",
	ios: "iOS",
	macos: "macOS",
	linux: "Linux",
} as const;

/** A browser we name: "chrome". */
export type Browser = keyof typeof BROWSER_NAME_BY_BROWSER;

/** A system we name: "macos". */
export type System = keyof typeof SYSTEM_NAME_BY_SYSTEM;

/** The browser and system a user agent names; either null when it names none we know. */
export type Device = {
	/** The browser: "chrome". */
	browser: Browser | null;
	/** The system: "macos". */
	system: System | null;
};

/**
 * Each browser and the token its user agent carries, in the order they are checked: Edge's and
 * Opera's agents name Chrome too, and Chrome's names Safari, so they go first.
 */
const BROWSER_TOKENS: readonly (readonly [Browser, string])[] = [
	["edge", "Edg/"],
	["opera", "OPR/"],
	["firefox", "Firefox/"],
	["chrome", "Chrome/"],
	["safari", "Safari/"],
];

/** Each system and the token its user agent carries: Android's agents name Linux too, so it goes first. */
const SYSTEM_TOKENS: readonly (readonly [System, string])[] = [
	["windows", "Windows"],
	["android", "Android"],
	["ios", "iPhone"],
	["macos", "Mac OS X"],
	["linux", "Linux"],
];

/** The browser and system the user agent names (see the file's overview). */
export function describeDevice(agent: string | null): Device {
	if (agent === null) return { browser: null, system: null };
	return { browser: findNamed(BROWSER_TOKENS, agent), system: findNamed(SYSTEM_TOKENS, agent) };
}

/**
 * The first of `tokens` whose token the agent carries, by its id; null for none:
 *   (BROWSER_TOKENS, "… Chrome/131.0 … Edg/131.0") → "edge", checked before Chrome
 */
function findNamed<Id extends string>(
	tokens: readonly (readonly [Id, string])[],
	agent: string,
): Id | null {
	const found = tokens.find(([, token]) => agent.includes(token));
	if (found === undefined) return null;
	const [id] = found;
	return id;
}
