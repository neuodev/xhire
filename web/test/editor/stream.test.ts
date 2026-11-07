import type { EditorCode } from "@xhire/db/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CodeStream, nextVersion, STREAM_MS, type Unversioned } from "@/editor/stream";

/** When each test starts, in ms since the epoch. */
const START = 1_762_500_000_000;

/** The editor as the candidate starts typing. */
const TWO_SUM: Unversioned = {
	language: "python",
	code: "def two_sum(nums, target):",
	selection: null,
};

/** A stream over an editor the test changes by hand; null for one not open. Every send goes. */
function streaming(initial: Unversioned | null = TWO_SUM) {
	let editor = initial;
	const send = vi.fn<(sent: EditorCode) => Promise<boolean>>(async () => true);
	const stream = new CodeStream({ read: () => editor, send });
	return {
		stream,
		send,
		/** Sets the editor to `next`, and tells the stream it changed. */
		type(next: Unversioned) {
			editor = next;
			stream.change();
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
});

describe("nextVersion", () => {
	it.each([
		["the time, for the first", null, 1_000, 1_000],
		["the time, once past the last", 1_000, 1_300, 1_300],
		["one past the last, in the same ms", 1_000, 1_000, 1_001],
		["one past the last, with the clock set back", 1_000, 900, 1_001],
	])("is %s", (_, last, now, version) => {
		expect(nextVersion(last, now)).toBe(version);
	});
});

describe("CodeStream", () => {
	it("sends right after the first change, stamped with the time", () => {
		const { stream, send } = streaming();
		stream.change();
		expect(send).not.toHaveBeenCalled();

		vi.advanceTimersByTime(0);
		expect(send.mock.calls).toEqual([[{ ...TWO_SUM, version: START }]]);
	});

	it("sends at most once every STREAM_MS, ending on the latest change", () => {
		const { type, send } = streaming();
		type(TWO_SUM);
		vi.advanceTimersByTime(100);
		type({ ...TWO_SUM, code: "def" });
		vi.advanceTimersByTime(100);
		type({ ...TWO_SUM, code: "def two" });
		vi.advanceTimersByTime(STREAM_MS - 200 - 1);
		expect(send).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(1);
		expect(send.mock.calls.at(1)).toEqual([
			{ ...TWO_SUM, code: "def two", version: START + STREAM_MS },
		]);
	});

	it("sends right after a change that comes long after the last send", () => {
		const { type, send } = streaming();
		type(TWO_SUM);
		vi.advanceTimersByTime(1_000);
		type({ ...TWO_SUM, code: "" });
		vi.advanceTimersByTime(0);
		expect(send.mock.calls.at(1)).toEqual([{ ...TWO_SUM, code: "", version: START + 1_000 }]);
	});

	it("skips a change the agent already has, as a cursor moved inside a line", () => {
		const { type, send } = streaming();
		type(TWO_SUM);
		vi.advanceTimersByTime(STREAM_MS);
		type({ ...TWO_SUM });
		vi.advanceTimersByTime(STREAM_MS);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it.each([
		["the language", { ...TWO_SUM, language: "go" }],
		["the selection", { ...TWO_SUM, selection: { start: 1, end: 1 } }],
	] as const)("sends a change of %s alone", (_, next) => {
		const { type, send } = streaming();
		type(TWO_SUM);
		vi.advanceTimersByTime(STREAM_MS);
		type(next);
		vi.advanceTimersByTime(STREAM_MS);
		expect(send.mock.calls.at(1)).toEqual([{ ...next, version: START + STREAM_MS }]);
	});

	it("resends what the agent has at once, for one that just joined, with a new version", () => {
		const { stream, type, send } = streaming();
		type(TWO_SUM);
		vi.advanceTimersByTime(0);
		stream.resend();
		expect(send.mock.calls).toEqual([
			[{ ...TWO_SUM, version: START }],
			[{ ...TWO_SUM, version: START + 1 }],
		]);
	});

	it("sends nothing while the editor is not open", () => {
		const { stream, send } = streaming(null);
		stream.change();
		vi.advanceTimersByTime(STREAM_MS);
		stream.resend();
		expect(send).not.toHaveBeenCalled();
	});

	it("sends again after a failed send, even unchanged, with a new version", async () => {
		const { stream, type, send } = streaming();
		send.mockResolvedValueOnce(false);
		type(TWO_SUM);
		await vi.advanceTimersByTimeAsync(0);
		vi.advanceTimersByTime(STREAM_MS);

		stream.change();
		await vi.advanceTimersByTimeAsync(0);
		expect(send.mock.calls).toEqual([
			[{ ...TWO_SUM, version: START }],
			[{ ...TWO_SUM, version: START + STREAM_MS }],
		]);
	});

	it("keeps what went after a send that failed later", async () => {
		const { type, send } = streaming();
		/** The first send fails only once the second has gone. */
		let failFirst = (_: boolean) => {};
		send.mockImplementationOnce(() => new Promise((resolve) => (failFirst = resolve)));
		type(TWO_SUM);
		vi.advanceTimersByTime(STREAM_MS);
		const longer = { ...TWO_SUM, code: `${TWO_SUM.code}\n  pass` };
		type(longer);
		vi.advanceTimersByTime(STREAM_MS);
		failFirst(false);
		await vi.advanceTimersByTimeAsync(0);

		type(longer);
		vi.advanceTimersByTime(STREAM_MS);
		expect(send).toHaveBeenCalledTimes(2);
	});

	it("drops the send that waits once stopped", () => {
		const { stream, send } = streaming();
		stream.change();
		stream.stop();
		vi.advanceTimersByTime(STREAM_MS);
		expect(send).not.toHaveBeenCalled();
	});
});
