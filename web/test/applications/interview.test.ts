import { describe, expect, it } from "vitest";

import { anchorOf, excerptOf, momentOf, pointsOf } from "@/applications/interview";

/** A minute, in ms. */
const MINUTE = 60_000;

/** An interview begun at minute 3 and held over two sessions: 0 to 5, then 20 to 27. */
const CALL = {
	interview: { startedAt: 3 * MINUTE },
	sessions: [
		{ openedAt: 0, seenAt: 5 * MINUTE },
		{ openedAt: 20 * MINUTE, seenAt: 27 * MINUTE },
	],
};

describe("momentOf", () => {
	it("counts from the first question", () => {
		expect(momentOf({ at: 4 * MINUTE, call: CALL })).toBe("1:00");
	});

	it("leaves out the time between two sessions", () => {
		expect(momentOf({ at: 22 * MINUTE, call: CALL })).toBe("4:00");
	});

	it("stops at a session's last sign of life", () => {
		expect(momentOf({ at: 30 * MINUTE, call: CALL })).toBe("9:00");
	});

	it("has no place for a moment that never came", () => {
		expect(momentOf({ at: null, call: CALL })).toBeNull();
	});

	it("has no place before the interview began", () => {
		const call = { ...CALL, interview: { startedAt: null } };
		expect(momentOf({ at: 4 * MINUTE, call })).toBeNull();
	});
});

describe("pointsOf", () => {
	it("counts the points the answer showed", () => {
		const heard = [
			{ point: "Gives numbers", shown: true },
			{ point: "Names a trade-off", shown: false },
		];
		expect(pointsOf({ status: "done", heard })).toEqual({ shown: 1, total: 2 });
	});

	it("counts nothing for a question skipped", () => {
		expect(pointsOf({ status: "skipped", heard: [] })).toBeNull();
	});

	it("counts nothing with no points to listen for", () => {
		expect(pointsOf({ status: "done", heard: [] })).toBeNull();
	});

	it("counts nothing before it is finished", () => {
		expect(pointsOf({ status: "done", heard: null })).toBeNull();
	});
});

describe("anchorOf", () => {
	it("writes a range of lines", () => {
		expect(anchorOf({ path: "src/limiter.ts", from: 42, to: 67 })).toBe("src/limiter.ts:42-67");
	});

	it("writes one line once", () => {
		expect(anchorOf({ path: "src/limiter.ts", from: 14, to: 14 })).toBe("src/limiter.ts:14");
	});
});

describe("excerptOf", () => {
	it("takes both ends of the lines asked for", () => {
		expect(excerptOf("a\nb\nc", { path: "a.ts", from: 2, to: 3 })).toBe("b\nc");
	});

	it("is empty for lines the file does not have", () => {
		expect(excerptOf("a", { path: "a.ts", from: 5, to: 6 })).toBe("");
	});
});
