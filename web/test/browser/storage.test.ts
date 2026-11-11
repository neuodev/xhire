import { memoryStorage } from "@test/storage";
import { InterviewIdSchema } from "@xhire/common";
import type { Code } from "@xhire/db/schemas";
import { afterEach, describe, expect, it, vi } from "vitest";

import { browserStorage } from "@/browser/storage";

/** The interview whose code a test keeps. */
const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** A browser storage that throws on every call, as a blocked or full one does. */
function stubFailingStorage(area: "localStorage" | "sessionStorage") {
	const fail = () => {
		throw new Error("QuotaExceededError");
	};
	vi.stubGlobal(area, { getItem: fail, setItem: fail, removeItem: fail });
}

afterEach(() => vi.unstubAllGlobals());

describe("browserStorage", () => {
	it("keeps a value as JSON under its key, and reads it back", () => {
		const local = memoryStorage("localStorage");

		browserStorage.starred.write(["theme-dark"]);

		expect(local.getItem("starred-commands")).toBe('["theme-dark"]');
		expect(browserStorage.starred.read()).toEqual(["theme-dark"]);
	});

	it("reads null for nothing kept, and forgets a value once removed", () => {
		memoryStorage("localStorage");

		expect(browserStorage.voice.read()).toBeNull();
		browserStorage.voice.write({ kind: "realtime", voice: "cedar" });
		expect(browserStorage.voice.read()).toEqual({ kind: "realtime", voice: "cedar" });
		browserStorage.voice.remove();
		expect(browserStorage.voice.read()).toBeNull();
	});

	it("reads a voice kept by the palette's old option ids as nothing, so calls run on the default", () => {
		memoryStorage("localStorage", { "call-voice": '"realtime-cedar"' });

		expect(browserStorage.voice.read()).toBeNull();
	});

	it("reads null for what is not JSON, or not its schema, and removes it", () => {
		const local = memoryStorage("localStorage", {
			"starred-commands": "{",
			"call-voice": "[1]",
		});

		expect(browserStorage.starred.read()).toBeNull();
		expect(browserStorage.voice.read()).toBeNull();
		expect(local.getItem("starred-commands")).toBeNull();
		expect(local.getItem("call-voice")).toBeNull();
	});

	it("keeps a session's slot in sessionStorage, and an interview's code under the interview", () => {
		const session = memoryStorage("sessionStorage");
		const local = memoryStorage("localStorage");
		const code: Code[] = [{ language: "python", code: "print(1)" }];

		browserStorage.sections.write(["/#hero"]);
		browserStorage.code(INTERVIEW).write(code);

		expect(session.getItem("seen-sections")).toBe('["/#hero"]');
		expect(local.getItem(`interview-code:${INTERVIEW}`)).toBe(JSON.stringify(code));
		expect(browserStorage.code(INTERVIEW).read()).toEqual(code);
	});

	it("reads null, and drops what it writes, where the storage throws or is not there at all", () => {
		stubFailingStorage("localStorage");

		expect(browserStorage.starred.read()).toBeNull();
		expect(() => browserStorage.starred.write(["theme-dark"])).not.toThrow();
		expect(() => browserStorage.starred.remove()).not.toThrow();

		vi.unstubAllGlobals();
		expect(browserStorage.starred.read()).toBeNull();
		expect(() => browserStorage.starred.write(["theme-dark"])).not.toThrow();
	});
});
