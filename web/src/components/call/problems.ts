/**
 * Why the camera or mic did not open. The browser shows the candidate nothing then; it only hands
 * us an error. From it, the permission states and the devices listed, we work out what to say.
 */

import { safePromise } from "@xhire/common";

import type { Platform } from "@/components/call/browser";

/**
 * - mobile: a phone or tablet; the call needs a computer.
 * - unsupported: a browser we do not support, or one that cannot use the camera at all.
 * - dismissed: the prompt closed without an answer; asking again shows it again.
 * - blocked: the browser refuses without asking; only its site settings can allow us.
 * - system: the browser may, but the computer's privacy settings block it.
 * - missing: no such device is connected.
 * - in-use: another app holds the device.
 * - other: anything else.
 */
export type Reason =
	| "mobile"
	| "unsupported"
	| "dismissed"
	| "blocked"
	| "system"
	| "missing"
	| "in-use"
	| "other";

/** The device a problem is about; "both" also when we cannot tell which. */
export type Device = "camera" | "microphone" | "both";

export type Problem = { reason: Reason; device: Device };

/**
 * A refusal faster than this, in milliseconds, came without a prompt: the browser remembered a
 * block, or Chrome stopped prompting after a few dismissals. A person takes longer to answer.
 */
const PROMPTLESS_MS = 500;

/** Each device's permission and kind of input. */
const INPUTS = {
	camera: { permission: "camera", kind: "videoinput" },
	microphone: { permission: "microphone", kind: "audioinput" },
} satisfies Record<Exclude<Device, "both">, { permission: PermissionName; kind: MediaDeviceKind }>;

/** The permissions the call needs. */
const PERMISSIONS = Object.values(INPUTS).map(({ permission }) => permission);

/**
 * Why `platform` cannot join, known from its user agent alone, so the server can tell too: a phone
 * or tablet, or a browser we do not support. Null when it may try.
 */
export function barred({ browser, system }: Platform): Problem | null {
	if (system === "mobile") return { reason: "mobile", device: "both" };
	if (browser === null) return { reason: "unsupported", device: "both" };
	return null;
}

/** Whether the browser will prompt for a device; false when it does not say, as in Firefox. */
export async function prompting(): Promise<boolean> {
	const states = await Promise.all(PERMISSIONS.map(state));
	return states.includes("prompt");
}

/** Why opening the devices failed with `error`, `elapsed` milliseconds after asking. */
export async function diagnose({
	error,
	elapsed,
}: {
	error: Error;
	elapsed: number;
}): Promise<Problem> {
	if (error.name === "NotAllowedError") return refusal(elapsed);
	if (error.name === "NotFoundError" || error.name === "OverconstrainedError")
		return { reason: "missing", device: await absent() };
	if (error.name === "NotReadableError" || error.name === "AbortError")
		return { reason: "in-use", device: await failing() };
	return { reason: "other", device: "both" };
}

/**
 * Why `device` stopped during the call: blocked by the browser, or unplugged; null when neither,
 * so the candidate turned it off. Never opens the device, so never prompts.
 */
export async function trouble(device: Exclude<Device, "both">): Promise<Problem | null> {
	const { permission, kind } = INPUTS[device];
	if ((await state(permission)) === "denied") return { reason: "blocked", device };
	const listed = await kinds();
	if (listed !== null && !listed.has(kind)) return { reason: "missing", device };
	return null;
}

/** Calls `retry` when `problem` may have cleared; returns the function that stops watching. */
export function watch(problem: Problem, retry: () => void): () => void {
	const controller = new AbortController();
	const { signal } = controller;
	if (problem.reason === "missing")
		navigator.mediaDevices.addEventListener("devicechange", retry, { signal });
	if (problem.reason === "blocked" || problem.reason === "dismissed")
		for (const name of PERMISSIONS)
			void safePromise(navigator.permissions.query({ name })).then((status) => {
				if (status.succeeded()) status.unwrap().addEventListener("change", retry, { signal });
			});
	return () => controller.abort();
}

/** Whether the candidate has not allowed the devices: the prompt closed, or a block. */
export function refused({ reason }: Problem): boolean {
	return reason === "dismissed" || reason === "blocked";
}

/** The device two flags name; "both" when both or neither are set, since then we cannot tell. */
export function named(camera: boolean, microphone: boolean): Device {
	if (camera === microphone) return "both";
	if (camera) return "camera";
	return "microphone";
}

/** A refusal, told apart by the permission states, or by its speed where they are not reported. */
async function refusal(elapsed: number): Promise<Problem> {
	const [camera, microphone] = await Promise.all([state("camera"), state("microphone")]);
	if (camera === "denied" || microphone === "denied")
		return { reason: "blocked", device: named(camera === "denied", microphone === "denied") };
	if (camera === "granted" && microphone === "granted")
		return { reason: "system", device: await failing() };
	if (elapsed < PROMPTLESS_MS) return { reason: "blocked", device: "both" };
	return { reason: "dismissed", device: "both" };
}

/** The permission's state, or null when the browser does not report it. */
async function state(name: PermissionName): Promise<PermissionState | null> {
	const status = await safePromise(navigator.permissions.query({ name }));
	if (status.errored()) return null;
	return status.unwrap().state;
}

/** Which kind of device is not connected. */
async function absent(): Promise<Device> {
	const listed = await kinds();
	if (listed === null) return "both";
	return named(!listed.has("videoinput"), !listed.has("audioinput"));
}

/** The kinds of device connected, or null when the browser does not list them. Never prompts. */
async function kinds(): Promise<Set<MediaDeviceKind> | null> {
	const devices = await safePromise(navigator.mediaDevices.enumerateDevices());
	if (devices.errored()) return null;
	return new Set(devices.unwrap().map((device) => device.kind));
}

/**
 * Which device fails when asked for alone. Only after the permission is given, so asking again
 * never prompts.
 */
async function failing(): Promise<Device> {
	const [camera, microphone] = await Promise.all([fails({ video: true }), fails({ audio: true })]);
	return named(camera, microphone);
}

/** Whether asking for `constraints` alone fails; the device is closed again either way. */
async function fails(constraints: MediaStreamConstraints): Promise<boolean> {
	const stream = await safePromise(navigator.mediaDevices.getUserMedia(constraints));
	if (stream.errored()) return true;
	for (const track of stream.unwrap().getTracks()) track.stop();
	return false;
}
