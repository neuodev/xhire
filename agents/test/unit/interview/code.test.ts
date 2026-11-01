import { log } from "@livekit/agents";
import { migratedFile, seededInterview } from "@test/db";
import { job, textReader, toolOptions } from "@test/livekit";
import { CODE_TOPIC } from "@xhire/common";
import type { Code } from "@xhire/db/node";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { LiveCode, liveCode, readSolution } from "@/interview/code";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** When code is saved in these tests, in ms since the epoch: 2026-10-31 12:00 UTC. */
const NOW = Date.UTC(2026, 9, 31, 12);

/** The note while the model has not read the code. */
const NOTE = "The code changed since your last read.";

/** Twelve lines of Python. */
const LONG: Code = {
	language: "python",
	code: Array.from({ length: 12 }, (_, line) => `value_${line} = ${line}`).join("\n"),
};

/** LONG with its first line changed. */
const EDITED: Code = { ...LONG, code: LONG.code.replace("value_0 = 0", "value_0 = 100") };

/** LiveCode that has received `code`. */
function holding(code: Code): LiveCode {
	const live = new LiveCode();
	live.receive(code);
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
});

describe("read", () => {
	it("says so before any code", () => {
		expect(new LiveCode().read()).toBe("the candidate has not written any code yet");
	});

	it("gives the whole code on the first read", () => {
		expect(holding(LONG).read()).toEqual(LONG);
	});

	it("gives the whole code again once it changes", () => {
		const live = holding(LONG);
		live.read();
		live.receive(EDITED);
		expect(live.read()).toEqual(EDITED);
	});

	it("gives the whole code after a language change, even with the same text", () => {
		const live = holding(LONG);
		live.read();
		const ruby: Code = { ...LONG, language: "ruby" };
		live.receive(ruby);
		expect(live.read()).toEqual(ruby);
	});

	it("says nothing changed since the last read", () => {
		const live = holding(LONG);
		live.read();
		expect(live.read()).toBe("unchanged since your last read");
		live.receive({ ...LONG });
		expect(live.read()).toBe("unchanged since your last read");
	});

	it("says the code is empty when it was cleared, whitespace included", () => {
		const live = holding(LONG);
		live.read();
		live.receive({ language: "python", code: " \n\t" });
		expect(live.read()).toBe("the candidate's python code is empty");
	});

	it("gives the whole code once code comes after an empty one", () => {
		const live = holding({ language: "python", code: "" });
		live.read();
		const written: Code = { language: "python", code: "print(1)" };
		live.receive(written);
		expect(live.read()).toEqual(written);
	});
});

describe("note", () => {
	it("says nothing before any code", () => {
		expect(new LiveCode().note()).toBeNull();
	});

	it("says the code changed, never the code", () => {
		expect(holding(LONG).note()).toBe(NOTE);
	});

	it("stops once the model reads the code, and returns when it changes again", () => {
		const live = holding(LONG);
		live.read();
		expect(live.note()).toBeNull();
		live.receive(EDITED);
		expect(live.note()).toBe(NOTE);
	});

	it("stays when the code changes back to what the model has not read", () => {
		const live = holding(LONG);
		live.receive(EDITED);
		live.receive(LONG);
		expect(live.note()).toBe(NOTE);
	});
});

describe("seed", () => {
	const saved = { ...LONG, interviewId: "interview", savedAt: NOW - 40_000 };

	it("takes code saved before the call", () => {
		const live = new LiveCode();
		live.seed(saved);
		expect(live.note()).toBe(NOTE);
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

	it("takes the code the page sends", async () => {
		const { live, deliver } = await listening(seededInterview(FILE).interviewId);
		const go: Code = { language: "go", code: "package main" };
		deliver(JSON.stringify(go));
		await vi.waitFor(() => expect(live.note()).toBe(NOTE));
		expect(live.read()).toEqual(go);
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
