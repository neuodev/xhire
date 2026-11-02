import type { Code } from "@xhire/db/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Autosave, type Drafts, PAUSE_MS, SAVE_MS } from "@/components/call/autosave";
import type { Kept } from "@/server/code";

/** The key the code is stored under, what the server has, and code the candidate types. */
const KEY = "interview-code:1";
const GO: Code = { language: "go", code: "func twoSum() {}" };
const SAVED: Drafts = { language: "python", code: { python: "", go: GO.code } };
const EMPTY: Code = { language: "python", code: "" };
const TWO_SUM: Code = { language: "python", code: "def two_sum(nums):" };
const TARGET: Code = { language: "python", code: "def two_sum(nums, target):" };

/** A store as localStorage is, in memory. */
function memoryStore(items: Record<string, string> = {}) {
	const kept = new Map(Object.entries(items));
	return {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key),
	};
}

/** A server that keeps whatever it is sent. */
function server(answer: Kept = "kept") {
	return { save: vi.fn(async (_: Code) => answer), snapshot: vi.fn(async (_: Code) => answer) };
}

/** An Autosave over the server and the store, from SAVED. */
function autosave(sent = server(), store = memoryStore()) {
	return new Autosave({ ...sent, store, key: KEY, saved: SAVED });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Autosave", () => {
	it("snapshots the code once typing pauses, keeping it in the store until the server has it", async () => {
		const sent = server();
		const store = memoryStore();
		const code = autosave(sent, store);

		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(PAUSE_MS - 1);
		code.change(TARGET);
		expect(store.getItem(KEY)).toBe(JSON.stringify([TARGET]));
		await vi.advanceTimersByTimeAsync(PAUSE_MS);

		expect(sent.snapshot.mock.calls).toEqual([[TARGET]]);
		expect(store.getItem(KEY)).toBeNull();
		expect(code.code).toEqual(TARGET);
	});

	it("saves code that changed every SAVE_MS while typing goes on, and nothing that didn't", async () => {
		const sent = server();
		const code = autosave(sent);
		code.start();

		await vi.advanceTimersByTimeAsync(SAVE_MS);
		expect(sent.save).not.toHaveBeenCalled();
		for (let typed = 0; typed < SAVE_MS; typed += PAUSE_MS / 2) {
			code.change({ ...TWO_SUM, code: `${TWO_SUM.code} # ${typed}` });
			await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
		}

		expect(sent.save).toHaveBeenCalledOnce();
		expect(sent.snapshot).not.toHaveBeenCalled();
	});

	it("starts from code a reload left unsaved, and snapshots it at once", async () => {
		const sent = server();
		const code = autosave(sent, memoryStore({ [KEY]: JSON.stringify([TWO_SUM]) }));

		expect(code.code).toEqual(TWO_SUM);
		code.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(sent.snapshot.mock.calls).toEqual([[TWO_SUM]]);
	});

	it("starts from the server's code when the store has none, or none it can read", async () => {
		const sent = server();

		expect(autosave(sent).code).toEqual(EMPTY);
		expect(autosave(sent, memoryStore({ [KEY]: "{" })).code).toEqual(EMPTY);
		expect(new Autosave({ ...sent, store: null, key: KEY, saved: SAVED }).code).toEqual(EMPTY);
		autosave(sent).start();
		await vi.advanceTimersByTimeAsync(0);
		expect(sent.snapshot).not.toHaveBeenCalled();
	});

	it("retries a failed request with the next save, keeping the code stored meanwhile", async () => {
		const sent = server();
		sent.snapshot.mockRejectedValueOnce(new Error("offline"));
		const store = memoryStore();
		const code = autosave(sent, store);
		code.start();

		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		expect(store.getItem(KEY)).toBe(JSON.stringify([TWO_SUM]));
		await vi.advanceTimersByTimeAsync(SAVE_MS);

		expect(sent.save.mock.calls).toEqual([[TWO_SUM]]);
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

	it("snapshots the code a language is left with, ahead of the language moved to", async () => {
		const sent = server();
		const code = autosave(sent);

		code.change(TWO_SUM);
		code.change(GO);
		await vi.advanceTimersByTimeAsync(0);
		expect(sent.snapshot.mock.calls).toEqual([[TWO_SUM]]);
		await vi.advanceTimersByTimeAsync(PAUSE_MS);

		expect(sent.snapshot.mock.calls).toEqual([[TWO_SUM], [GO]]);
	});

	it("keeps every language a reload left unsaved, saving the others ahead of the open one", async () => {
		const sent = server();
		const store = memoryStore({ [KEY]: JSON.stringify([TWO_SUM, GO]) });
		const code = autosave(sent, store);

		expect(code.code).toEqual(GO);
		expect(code.codeIn("python")).toEqual(TWO_SUM);
		code.start();
		await vi.advanceTimersByTimeAsync(0);

		expect(sent.save.mock.calls).toEqual([[TWO_SUM]]);
		expect(sent.snapshot.mock.calls).toEqual([[GO]]);
		expect(sent.save).toHaveBeenCalledBefore(sent.snapshot);
		expect(store.getItem(KEY)).toBeNull();
	});

	it("sends one request at a time, and keeps code typed while one was in flight", async () => {
		const sent = server();
		let answer = (_: Kept) => {};
		sent.snapshot.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
		const store = memoryStore();
		const code = autosave(sent, store);

		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		code.change(TARGET);
		code.leave();
		expect(sent.snapshot).toHaveBeenCalledOnce();
		answer("kept");
		await vi.runAllTimersAsync();

		expect(sent.snapshot.mock.calls).toEqual([[TWO_SUM], [TARGET]]);
		expect(store.getItem(KEY)).toBeNull();
	});

	it("leaving sends the snapshot waiting for a pause at once, else saves what changed", async () => {
		const sent = server();
		sent.snapshot.mockRejectedValueOnce(new Error("offline"));
		const code = autosave(sent);

		code.change(TWO_SUM);
		code.leave();
		await vi.advanceTimersByTimeAsync(0);
		expect(sent.snapshot.mock.calls).toEqual([[TWO_SUM]]);
		code.leave();
		await vi.advanceTimersByTimeAsync(0);

		expect(sent.save.mock.calls).toEqual([[TWO_SUM]]);
	});

	it("tells its listener each snapshot, even while the server holds the request, until it stops", async () => {
		const sent = server();
		sent.snapshot.mockImplementationOnce(() => new Promise(() => {}));
		const code = autosave(sent);
		const listener = vi.fn();
		const stop = code.subscribe(listener);

		code.change(TWO_SUM);
		expect(listener).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		code.change(TARGET);
		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		expect(listener.mock.calls).toEqual([[TWO_SUM], [TARGET]]);

		stop();
		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it("tells its listener the language moved to at once, after the snapshot of the one left", async () => {
		const code = autosave();
		const listener = vi.fn();
		code.subscribe(listener);

		code.change(TWO_SUM);
		code.change(GO);
		expect(listener.mock.calls).toEqual([[TWO_SUM], [GO]]);

		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		code.change(TWO_SUM);
		expect(listener).toHaveBeenLastCalledWith(TWO_SUM);
	});

	it("sends and stores nothing more once the interview is closed", async () => {
		const sent = server("closed");
		const store = memoryStore();
		const code = autosave(sent, store);
		const stop = code.start();

		code.change(TWO_SUM);
		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		code.change(TARGET);
		await vi.advanceTimersByTimeAsync(PAUSE_MS);
		stop();
		await vi.advanceTimersByTimeAsync(SAVE_MS);

		expect(sent.snapshot.mock.calls).toEqual([[TWO_SUM]]);
		expect(sent.save).not.toHaveBeenCalled();
		expect(store.getItem(KEY)).toBeNull();
	});
});
