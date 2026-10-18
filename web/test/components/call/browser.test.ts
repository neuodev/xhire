import { describe, expect, it } from "vitest";

import { detect } from "@/components/call/browser";

/** A desktop and an Android Chrome's shared tail, which Edge, Opera and Samsung's add to. */
const CHROME = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0";

describe("detect", () => {
	it.each([
		["Chrome on macOS", `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Safari/537.36`],
		["Chrome on Windows", `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`],
		["Chrome on Linux", `Mozilla/5.0 (X11; Linux x86_64) ${CHROME} Safari/537.36`],
		[
			"Chrome on Android",
			`Mozilla/5.0 (Linux; Android 14; SM-S918B) ${CHROME} Mobile Safari/537.36`,
		],
		[
			"Chrome on iOS",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1",
		],
	])("finds %s", (_, userAgent) => {
		expect(detect(userAgent).browser).toBe("chrome");
	});

	it.each([
		[
			"Edge on Windows",
			`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/130.0.0.0`,
			"edge",
		],
		[
			"Edge on Android",
			`Mozilla/5.0 (Linux; Android 14) ${CHROME} Mobile Safari/537.36 EdgA/130.0.0.0`,
			"edge",
		],
		[
			"Firefox on Windows",
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0",
			"firefox",
		],
		[
			"Firefox on iOS",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/131.0 Mobile/15E148 Safari/605.1.15",
			"firefox",
		],
	])("finds %s, before the Chrome or Safari it names", (_, userAgent, browser) => {
		expect(detect(userAgent).browser).toBe(browser);
	});

	it.each([
		[
			"Safari",
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
		],
		["Opera", `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 OPR/115.0.0.0`],
		[
			"Samsung Internet",
			`Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36`,
		],
		[
			"WhatsApp's Android WebView",
			`Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36`,
		],
		[
			"Instagram on iOS",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0",
		],
		[
			"LinkedIn on iOS",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 LinkedInApp/9.30",
		],
		[
			"Facebook on iOS",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]",
		],
	])("does not support %s", (_, userAgent) => {
		expect(detect(userAgent).browser).toBeNull();
	});

	it.each([
		["macOS", `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME}`, "macos"],
		["Windows", `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME}`, "windows"],
		["an Android phone as mobile", `Mozilla/5.0 (Linux; Android 14) ${CHROME} Mobile`, "mobile"],
		["an Android tablet as mobile", `Mozilla/5.0 (Linux; Android 14; SM-X710) ${CHROME}`, "mobile"],
		[
			"an iPhone as mobile, though it says Mac OS X",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) CriOS/130.0",
			"mobile",
		],
		["Linux as other", `Mozilla/5.0 (X11; Linux x86_64) ${CHROME}`, "other"],
	])("reads %s", (_, userAgent, system) => {
		expect(detect(userAgent).system).toBe(system);
	});
});
