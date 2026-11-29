import { describe, expect, it } from "vitest";

import { type Device, describeDevice } from "@/auth/device";

/** The browser and system a session's user agent names (src/auth/device.ts). */

describe("describeDevice", () => {
	it.each<[string, Device]>([
		[
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
			{ browser: "chrome", system: "macos" },
		],
		[
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
			{ browser: "edge", system: "windows" },
		],
		[
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0",
			{ browser: "opera", system: "windows" },
		],
		[
			"Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
			{ browser: "firefox", system: "linux" },
		],
		[
			"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
			{ browser: "chrome", system: "android" },
		],
		[
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
			{ browser: "safari", system: "ios" },
		],
		["curl/8.5.0", { browser: null, system: null }],
	])("reads %s as %o", (agent, device) => {
		expect(describeDevice(agent)).toEqual(device);
	});

	it("names nothing without a user agent", () => {
		expect(describeDevice(null)).toEqual({ browser: null, system: null });
	});
});
