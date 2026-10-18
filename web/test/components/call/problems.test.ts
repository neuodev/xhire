import { afterEach, describe, expect, it, vi } from "vitest";

import { barred, diagnose, named, prompting, trouble, watch } from "@/components/call/problems";

/** A browser for the tests: permission states (null when unreported), devices, and failures. */
type Browser = {
	camera?: PermissionState | null;
	microphone?: PermissionState | null;
	kinds?: MediaDeviceKind[];
	/** What fails when asked for alone, with the error the browser gives. */
	failing?: { video?: string; audio?: string };
};

/** A refusal slower than any browser's own, so a person answered it. */
const ANSWERED_MS = 3000;

/** A refusal too fast for a person: the browser answered without a prompt. */
const PROMPTLESS_MS = 50;

/** Stubs `navigator` with `browser`; its media devices are an EventTarget, for devicechange. */
function stub({
	camera = "prompt",
	microphone = "prompt",
	kinds = ["videoinput", "audioinput"],
	failing = {},
}: Browser = {}) {
	const states = { camera, microphone };
	const mediaDevices = Object.assign(new EventTarget(), {
		enumerateDevices: async () => kinds.map((kind) => ({ kind })),
		getUserMedia: async ({ video }: MediaStreamConstraints) => {
			const error = video ? failing.video : failing.audio;
			if (error !== undefined) throw new DOMException("", error);
			return { getTracks: () => [] };
		},
	});
	vi.stubGlobal("navigator", {
		permissions: {
			query: async ({ name }: { name: "camera" | "microphone" }) => {
				const state = states[name];
				if (state === null) throw new TypeError(`${name} is not a permission here`);
				return Object.assign(new EventTarget(), { state });
			},
		},
		mediaDevices,
	});
	return mediaDevices;
}

/** The browser's error of `name`. */
function refused(name: string): Error {
	return new DOMException("", name);
}

afterEach(() => vi.unstubAllGlobals());

describe("barred", () => {
	it.each([
		["a phone, even in Chrome", { browser: "chrome", system: "mobile" }, "mobile"],
		["a phone in a browser we do not support", { browser: null, system: "mobile" }, "mobile"],
		[
			"a computer in a browser we do not support",
			{ browser: null, system: "windows" },
			"unsupported",
		],
	] as const)("bars %s", (_, platform, reason) => {
		expect(barred(platform)).toEqual({ reason, device: "both" });
	});

	it("lets a supported browser on a computer try", () => {
		expect(barred({ browser: "firefox", system: "other" })).toBeNull();
	});
});

describe("diagnose", () => {
	it("names the device the browser blocks", async () => {
		stub({ camera: "denied", microphone: "granted" });
		const problem = await diagnose({ error: refused("NotAllowedError"), elapsed: PROMPTLESS_MS });
		expect(problem).toEqual({ reason: "blocked", device: "camera" });
	});

	it("blames the computer when the browser allows both, naming the device that fails alone", async () => {
		stub({ camera: "granted", microphone: "granted", failing: { audio: "NotAllowedError" } });
		const problem = await diagnose({ error: refused("NotAllowedError"), elapsed: PROMPTLESS_MS });
		expect(problem).toEqual({ reason: "system", device: "microphone" });
	});

	it.each([
		["Chrome", "prompt"],
		["Firefox, which reports no state", null],
	] as const)(
		"tells a prompt in %s answered by a person from one never shown",
		async (_, state) => {
			stub({ camera: state, microphone: state });
			const quick = await diagnose({ error: refused("NotAllowedError"), elapsed: PROMPTLESS_MS });
			const slow = await diagnose({ error: refused("NotAllowedError"), elapsed: ANSWERED_MS });
			expect(quick).toEqual({ reason: "blocked", device: "both" });
			expect(slow).toEqual({ reason: "dismissed", device: "both" });
		},
	);

	it.each(["NotFoundError", "OverconstrainedError"])(
		"names the device that is not connected on %s",
		async (name) => {
			stub({ kinds: ["audioinput"] });
			const problem = await diagnose({ error: refused(name), elapsed: PROMPTLESS_MS });
			expect(problem).toEqual({ reason: "missing", device: "camera" });
		},
	);

	it.each(["NotReadableError", "AbortError"])(
		"names the device another app holds on %s",
		async (name) => {
			stub({ camera: "granted", microphone: "granted", failing: { video: name } });
			const problem = await diagnose({ error: refused(name), elapsed: PROMPTLESS_MS });
			expect(problem).toEqual({ reason: "in-use", device: "camera" });
		},
	);

	it("calls anything else other", async () => {
		stub();
		const problem = await diagnose({ error: new TypeError("broken"), elapsed: PROMPTLESS_MS });
		expect(problem).toEqual({ reason: "other", device: "both" });
	});
});

describe("trouble", () => {
	it("finds a mic blocked mid-call", async () => {
		stub({ microphone: "denied" });
		expect(await trouble("microphone")).toEqual({ reason: "blocked", device: "microphone" });
	});

	it("finds a camera unplugged mid-call", async () => {
		stub({ camera: "granted", kinds: ["audioinput"] });
		expect(await trouble("camera")).toEqual({ reason: "missing", device: "camera" });
	});

	it("finds none when the candidate turned the device off", async () => {
		stub({ camera: "granted", microphone: "granted" });
		expect(await trouble("microphone")).toBeNull();
	});
});

describe("prompting", () => {
	it.each([
		["a device still to ask for", { camera: "granted", microphone: "prompt" }, true],
		["both allowed", { camera: "granted", microphone: "granted" }, false],
		["unreported states, as in Firefox", { camera: null, microphone: null }, false],
	] as const)("is %s: %s", async (_, states, expected) => {
		stub(states);
		expect(await prompting()).toBe(expected);
	});
});

describe("named", () => {
	it.each([
		[true, false, "camera"],
		[false, true, "microphone"],
		[true, true, "both"],
		[false, false, "both"],
	] as const)("names camera %s and mic %s as %s", (camera, microphone, device) => {
		expect(named(camera, microphone)).toBe(device);
	});
});

describe("watch", () => {
	it("retries on a plugged device until stopped", () => {
		const devices = stub();
		const retry = vi.fn();
		const stop = watch({ reason: "missing", device: "camera" }, retry);
		devices.dispatchEvent(new Event("devicechange"));
		stop();
		devices.dispatchEvent(new Event("devicechange"));
		expect(retry).toHaveBeenCalledOnce();
	});
});
