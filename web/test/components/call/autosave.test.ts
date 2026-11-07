import { memoryStorage } from "@test/storage";
import { InterviewIdSchema } from "@xhire/common";
import type { Code } from "@xhire/db/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { browserStorage } from "@/browser/storage";
import { Autosave, type Drafts, SAVE_MS } from "@/components/call/autosave";
import type { Kept } from "@/server/code";

/**
 * The interview, the key the browser keeps its code under, what the server has, and code the
 * candidate types.
 */
const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
const KEY = `interview-code:${INTERVIEW}`;
const GO: Code = { language: "go", code: "func twoSum() {}" };
const SAVED: Drafts = { language: "python", code: { python: "", go: GO.code } };
const EMPTY: Code = { language: "python", code: "" };
const TWO_SUM: Code = { language: "python", code: "def two_sum(nums):" };
const TARGET: Code = { language: "python", code: "def two_sum(nums, target):" };

/** The browser's localStorage, in memory, holding `items`: what the autosave keeps code in. */
function memoryStore(items: Record<string, string> = {}) {
	return memoryStorage("localStorage", items);
}

/** A server that answers every save with `answer`, keeping what it is sent. */
function server(answer: Kept = "kept") {
	return vi.fn(async (_: Code) => answer);
}

/**
 * An Autosave over the server, from SAVED, keeping its code in the browser's storage: `store`'s,
 * set as the browser's before it reads it.
 */
function autosave(save = server(), store = memoryStore()) {
	vi.stubGlobal("localStorage", store);
	return new Autosave({ save, stored: browserStorage.code(INTERVIEW), saved: SAVED });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("Autosave", () => {
	it("keeps each change in the store at once, and saves it with the next save, not before", async () => {
		const save = server();
		const store = memoryStore();
		const code = autosave(save, store);
		code.start();

		code.change(TWO_SUM);
		code.change(TARGET);
		expect(store.getItem(KEY)).toBe(JSON.stringify([TARGET]));
		await vi.advanceTimersByTimeAsync(SAVE_MS - 1);
		expect(save).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);

		expect(save.mock.calls).toEqual([[TARGET]]);
		expect(store.getItem(KEY)).toBeNull();
		expect(code.code).toEqual(TARGET);
	});

	it("saves code that changed every SAVE_MS while typing goes on, and nothing that didn't", async () => {
		const save = server();
		const code = autosave(save);
		code.start();

		await vi.advanceTimersByTimeAsync(SAVE_MS);
		expect(save).not.toHaveBeenCalled();
		for (let typed = 0; typed < 2 * SAVE_MS; typed += SAVE_MS / 4) {
			code.change({ ...TWO_SUM, code: `${TWO_SUM.code} # ${typed}` });
			await vi.advanceTimersByTimeAsync(SAVE_MS / 4);
		}

		expect(save).toHaveBeenCalledTimes(2);
	});

	it("starts from code a reload left unsaved, and saves it at once", async () => {
		const save = server();
		const code = autosave(save, memoryStore({ [KEY]: JSON.stringify([TWO_SUM]) }));

		expect(code.code).toEqual(TWO_SUM);
		code.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(save.mock.calls).toEqual([[TWO_SUM]]);
	});

	it("starts from the server's code when the store has none, or none it can read", async () => {
		const save = server();

		expect(autosave(save).code).toEqual(EMPTY);
		expect(autosave(save, memoryStore({ [KEY]: "{" })).code).toEqual(EMPTY);
		vi.unstubAllGlobals();
		/** As on the server, with no browser storage at all. */
		expect(
			new Autosave({ save, stored: browserStorage.code(INTERVIEW), saved: SAVED }).code,
		).toEqual(EMPTY);
		autosave(save).start();
		await vi.advanceTimersByTimeAsync(0);
		expect(save).not.toHaveBeenCalled();
	});

	it("retries a failed request with the next save, keeping the code stored meanwhile", async () => {
		const save = server();
		save.mockRejectedValueOnce(new Error("offline"));
		const store = memoryStore();
		const code = autosave(save, store);
		code.start();

		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(SAVE_MS);
		expect(store.getItem(KEY)).toBe(JSON.stringify([TWO_SUM]));
		await vi.advanceTimersByTimeAsync(SAVE_MS);

		expect(save.mock.calls).toEqual([[TWO_SUM], [TWO_SUM]]);
		expect(store.getItem(KEY)).toBeNull();
	});

	it("restores what each language holds: its code as left, else its template, else nothing", () => {
		const code = autosave();

		code.change(TWO_SUM);
		code.change(code.codeIn("go"));

		expect(code.code).toEqual(GO);
		expect(code.codeIn("python")).toEqual(TWO_SUM);
		expect(code.codeIn("ruby")).toEqual({ language: "ruby", code: "" });
	});

	it("saves every language that changed, the one changed last last, so it is the one opened again", async () => {
		const save = server();
		const code = autosave(save);
		code.start();

		code.change(GO);
		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(SAVE_MS);

		expect(save.mock.calls).toEqual([[GO], [TWO_SUM]]);
	});

	it("keeps every language a reload left unsaved, saving the others ahead of the open one", async () => {
		const save = server();
		const store = memoryStore({ [KEY]: JSON.stringify([TWO_SUM, GO]) });
		const code = autosave(save, store);

		expect(code.code).toEqual(GO);
		expect(code.codeIn("python")).toEqual(TWO_SUM);
		code.start();
		await vi.advanceTimersByTimeAsync(0);

		expect(save.mock.calls).toEqual([[TWO_SUM], [GO]]);
		expect(store.getItem(KEY)).toBeNull();
	});

	it("sends one request at a time, and keeps code typed while one was in flight", async () => {
		const save = server();
		let answer = (_: Kept) => {};
		save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
		const store = memoryStore();
		const code = autosave(save, store);

		code.change(TWO_SUM);
		code.leave();
		code.change(TARGET);
		code.leave();
		await vi.advanceTimersByTimeAsync(0);
		expect(save).toHaveBeenCalledOnce();
		answer("kept");
		await vi.runAllTimersAsync();

		expect(save.mock.calls).toEqual([[TWO_SUM], [TARGET]]);
		expect(store.getItem(KEY)).toBeNull();
	});

	it("saves what changed when the candidate leaves, and what stopping leaves", async () => {
		const save = server();
		const code = autosave(save);
		const stop = code.start();

		code.change(TWO_SUM);
		code.leave();
		await vi.advanceTimersByTimeAsync(0);
		code.change(TARGET);
		stop();
		await vi.advanceTimersByTimeAsync(0);

		expect(save.mock.calls).toEqual([[TWO_SUM], [TARGET]]);
	});

	it("sends and stores nothing more once the interview is closed", async () => {
		const save = server("closed");
		const store = memoryStore();
		const code = autosave(save, store);
		const stop = code.start();

		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(SAVE_MS);
		code.change(TARGET);
		await vi.advanceTimersByTimeAsync(SAVE_MS);
		stop();
		await vi.advanceTimersByTimeAsync(SAVE_MS);

		expect(save.mock.calls).toEqual([[TWO_SUM]]);
		expect(store.getItem(KEY)).toBeNull();
	});
});
