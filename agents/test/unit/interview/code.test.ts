import { log } from "@livekit/agents";
import { migratedFile, seededInterview } from "@test/db";
import { job, textReader, toolOptions } from "@test/livekit";
import { CODE_TOPIC } from "@xhire/common";
import type { Code } from "@xhire/db/node";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { MINUTE_MS } from "@/interview/clock";
import { LiveCode, liveCode, readSolution } from "@/interview/code";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The clock's time in these tests, in ms since the epoch: 2026-10-31 12:00 UTC. */
const NOW = Date.UTC(2026, 9, 31, 12);

/** Twelve lines of Python. */
const LONG: Code = {
	language: "python",
	code: Array.from({ length: 12 }, (_, line) => `value_${line} = ${line}`).join("\n"),
};

/** LONG with its first line changed, so its diff is shorter than the whole code. */
const EDITED: Code = { ...LONG, code: LONG.code.replace("value_0 = 0", "value_0 = 100") };

/** LiveCode that has received `code` just now. */
function holding(code: Code): LiveCode {
	const live = new LiveCode();
	live.receive(code, NOW);
	return live;
}

/** A job's room and a live code over it, with how to deliver `text` on the code's topic. */
async function listening(interviewId: string) {
	const { ctx, later } = job({ name: "room", people: [] });
	const live = await liveCode(ctx.room, interviewId);
	const deliver = (text: string) => {
		const handler = later.streams.get(CODE_TOPIC);
		if (handler === undefined) throw new Error("nothing listens for code");
		handler(textReader(text), { identity: "candidate" });
	};
	return { live, deliver };
}

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
	vi.useRealTimers();
});

describe("read", () => {
	it("says so before any code", () => {
		expect(new LiveCode().read()).toBe("the candidate has not written any code yet");
	});

	it("gives the whole code on the first read", () => {
		expect(holding(LONG).read()).toEqual(LONG);
	});

	it("gives the diff against the last read when it is shorter than the whole code", () => {
		const live = holding(LONG);
		live.read();
		live.receive(EDITED, NOW);
		expect(live.read()).toEqual({
			language: "python",
			diff: "-value_0 = 0\n+value_0 = 100\n value_1 = 1\n value_2 = 2",
		});
	});

	it("separates distant changes", () => {
		const live = holding(LONG);
		live.read();
		live.receive({ ...EDITED, code: EDITED.code.replace("value_11 = 11", "value_11 = 111") }, NOW);
		expect(live.read()).toEqual({
			language: "python",
			diff: [
				"-value_0 = 0",
				"+value_0 = 100",
				" value_1 = 1",
				" value_2 = 2",
				"@@",
				" value_9 = 9",
				" value_10 = 10",
				"-value_11 = 11",
				"+value_11 = 111",
			].join("\n"),
		});
	});

	it("gives the whole code when the diff would be longer", () => {
		const live = holding({ language: "python", code: "a" });
		live.read();
		const changed: Code = { language: "python", code: "b" };
		live.receive(changed, NOW);
		expect(live.read()).toEqual(changed);
	});

	it("gives the whole code after a language change, even with the same text", () => {
		const live = holding(LONG);
		live.read();
		const ruby: Code = { ...LONG, language: "ruby" };
		live.receive(ruby, NOW);
		expect(live.read()).toEqual(ruby);
	});

	it("says nothing changed since the last read", () => {
		const live = holding(LONG);
		live.read();
		expect(live.read()).toBe("unchanged since your last read");
		live.receive({ ...LONG }, NOW);
		expect(live.read()).toBe("unchanged since your last read");
	});

	it("says the code is empty when it was cleared, whitespace included", () => {
		const live = holding(LONG);
		live.read();
		live.receive({ language: "python", code: " \n\t" }, NOW);
		expect(live.read()).toBe("the candidate's python code is empty");
	});

	it("gives the whole code once code comes after an empty one", () => {
		const live = holding({ language: "python", code: "" });
		live.read();
		const written: Code = { language: "python", code: "print(1)" };
		live.receive(written, NOW);
		expect(live.read()).toEqual(written);
	});
});

describe("note", () => {
	it("says nothing before any code", () => {
		expect(new LiveCode().note()).toBeNull();
	});

	it("says how long ago the code changed, its language and its size, never the code", () => {
		const live = holding(LONG);
		vi.setSystemTime(NOW + 8_400);
		expect(live.note()).toBe("The code changed 8 seconds ago: python, 12 lines.");
	});

	it("counts one of each in the singular", () => {
		const live = holding({ language: "go", code: "package main" });
		vi.setSystemTime(NOW + 1_000);
		expect(live.note()).toBe("The code changed 1 second ago: go, 1 line.");
	});

	it("says minutes from a minute on", () => {
		const live = holding(LONG);
		vi.setSystemTime(NOW + 2 * MINUTE_MS);
		expect(live.note()).toBe("The code changed 2 minutes ago: python, 12 lines.");
	});

	it("reads a time ahead of our clock as none", () => {
		const live = new LiveCode();
		live.receive(LONG, NOW + 40);
		expect(live.note()).toBe("The code changed 0 seconds ago: python, 12 lines.");
	});

	it("says the code is empty", () => {
		const live = holding({ language: "python", code: "" });
		expect(live.note()).toBe("The code changed 0 seconds ago: python, empty.");
	});

	it("stops once the model reads the code, and returns when it changes again", () => {
		const live = holding(LONG);
		live.read();
		expect(live.note()).toBeNull();
		live.receive(EDITED, NOW);
		expect(live.note()).not.toBeNull();
	});

	it("stays when the code changes back to what the model has not read", () => {
		const live = holding(LONG);
		live.receive(EDITED, NOW);
		live.receive(LONG, NOW);
		expect(live.note()).not.toBeNull();
	});
});

describe("seed", () => {
	const saved = { ...LONG, interviewId: "interview", savedAt: NOW - 40_000 };

	it("takes code saved before the call, with when it was saved", () => {
		const live = new LiveCode();
		live.seed(saved);
		expect(live.note()).toBe("The code changed 40 seconds ago: python, 12 lines.");
		expect(live.read()).toEqual(LONG);
	});

	it("takes nothing when none is saved", () => {
		const live = new LiveCode();
		live.seed(null);
		expect(live.note()).toBeNull();
	});

	it("never replaces code the page has already sent", () => {
		const live = holding(EDITED);
		live.seed(saved);
		expect(live.read()).toEqual(EDITED);
	});
});

describe("liveCode", () => {
	it("starts from the interview's code in D1", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({ ...LONG, interviewId, savedAt: NOW });
		const { live } = await listening(interviewId);
		expect(live.read()).toEqual(LONG);
	});

	it("starts with none when D1 has none", async () => {
		const { live } = await listening(seededInterview(FILE).interviewId);
		expect(live.note()).toBeNull();
	});

	it("keeps only the latest code the page sends, and when it arrived", async () => {
		const { live, deliver } = await listening(seededInterview(FILE).interviewId);
		deliver(JSON.stringify(LONG));
		deliver(JSON.stringify({ language: "go", code: "package main" }));
		await vi.waitFor(() => expect(live.note()).toBe("The code changed 0 seconds ago: go, 1 line."));
	});

	it.each([
		["text that is not JSON", "{"],
		["JSON that is not code", JSON.stringify({ language: "cobol", code: "" })],
	])("logs and ignores %s", async (_, text) => {
		const warn = vi.spyOn(log(), "warn");
		const { live, deliver } = await listening(seededInterview(FILE).interviewId);
		deliver(text);
		await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
		expect(live.note()).toBeNull();
	});
});

describe("readSolution", () => {
	it("reads the code and marks it as read, with no arguments", async () => {
		const live = holding(LONG);
		const tool = readSolution(live);
		expect(tool.name).toBe("read-solution");
		expect(await tool.execute({}, toolOptions())).toEqual(LONG);
		expect(live.note()).toBeNull();
	});
});
