import { log } from "@livekit/agents";
import { Room } from "@livekit/rtc-node";
import { migratedFile, seededInterview } from "@test/db";
import { job, made, participant, textReader, toolOptions } from "@test/livekit";
import {
	CODE_TOPIC,
	HIGHLIGHT_TOPIC,
	type InterviewId,
	InterviewIdSchema,
	READ_CODE_METHOD,
} from "@xhire/common";
import type { Code } from "@xhire/db/node";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import {
	buildHighlightCodeTool,
	buildReadSolutionTool,
	LiveCode,
	loadLiveCode,
	numberCode,
} from "@/interview/code";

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

/** LiveCode whose LONG the model has read. */
function read(): LiveCode {
	const live = holding(LONG);
	live.readForModel();
	return live;
}

/** A job's room and a live code over it, with how to deliver `text` on the code's topic. */
async function listening(interviewId: InterviewId) {
	const { ctx, later } = job({ name: "room", people: [] });
	const live = await loadLiveCode(ctx.room, interviewId);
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

describe("numberCode", () => {
	it("numbers each line from 1, blank ones included, as the editor's gutter does", () => {
		expect(numberCode({ language: "python", code: "a = 1\n\nb = 2" })).toEqual({
			language: "python",
			code: "1: a = 1\n2: \n3: b = 2",
		});
	});
});

describe("readForModel", () => {
	it("says so before any code", () => {
		expect(new LiveCode().readForModel()).toBe("the candidate has not written any code yet");
	});

	it("gives the whole code on the first read", () => {
		expect(holding(LONG).readForModel()).toEqual(numberCode(LONG));
	});

	it("gives the whole code again once it changes", () => {
		const live = holding(LONG);
		live.readForModel();
		live.receive(EDITED);
		expect(live.readForModel()).toEqual(numberCode(EDITED));
	});

	it("gives the whole code after a language change, even with the same text", () => {
		const live = holding(LONG);
		live.readForModel();
		const ruby: Code = { ...LONG, language: "ruby" };
		live.receive(ruby);
		expect(live.readForModel()).toEqual(numberCode(ruby));
	});

	it("says nothing changed since the last read", () => {
		const live = holding(LONG);
		live.readForModel();
		expect(live.readForModel()).toBe("unchanged since your last read");
		live.receive({ ...LONG });
		expect(live.readForModel()).toBe("unchanged since your last read");
	});

	it("says the code is empty when it was cleared, whitespace included", () => {
		const live = holding(LONG);
		live.readForModel();
		live.receive({ language: "python", code: " \n\t" });
		expect(live.readForModel()).toBe("the candidate's python code is empty");
	});

	it("gives the whole code once code comes after an empty one", () => {
		const live = holding({ language: "python", code: "" });
		live.readForModel();
		const written: Code = { language: "python", code: "print(1)" };
		live.receive(written);
		expect(live.readForModel()).toEqual(numberCode(written));
	});
});

describe("checkLines", () => {
	/** The refusal when the numbers may not be those of the code. */
	const UNREAD = "Read the latest code first: call read-solution.";

	it.each([
		["a line", { start: 7, end: 7 }],
		["a range", { start: 7, end: 8 }],
		["up to the last line", { start: 1, end: 12 }],
	])("accepts %s of the code last read", (_, lines) => {
		expect(() => read().checkLines(lines)).not.toThrow();
	});

	it("refuses with no code", () => {
		expect(() => new LiveCode().checkLines({ start: 1, end: 1 })).toThrow(UNREAD);
	});

	it("refuses code never read", () => {
		expect(() => holding(LONG).checkLines({ start: 1, end: 1 })).toThrow(UNREAD);
	});

	it("refuses once the code changed, and accepts again after a read", () => {
		const live = read();
		live.receive(EDITED);
		expect(() => live.checkLines({ start: 1, end: 1 })).toThrow(UNREAD);
		live.readForModel();
		expect(() => live.checkLines({ start: 1, end: 1 })).not.toThrow();
	});

	it.each([
		["run backwards", { start: 8, end: 7 }],
		["pass the last line", { start: 12, end: 13 }],
	])("refuses lines that %s", (_, lines) => {
		expect(() => read().checkLines(lines)).toThrow(
			"Invalid lines: use 1 to 12, with start no later than end.",
		);
	});
});

describe("readChangeNote", () => {
	it("says nothing before any code", () => {
		expect(new LiveCode().readChangeNote()).toBeNull();
	});

	it("says the code changed, never the code", () => {
		expect(holding(LONG).readChangeNote()).toBe(NOTE);
	});

	it("stops once the model reads the code, and returns when it changes again", () => {
		const live = holding(LONG);
		live.readForModel();
		expect(live.readChangeNote()).toBeNull();
		live.receive(EDITED);
		expect(live.readChangeNote()).toBe(NOTE);
	});

	it("stays when the code changes back to what the model has not read", () => {
		const live = holding(LONG);
		live.receive(EDITED);
		live.receive(LONG);
		expect(live.readChangeNote()).toBe(NOTE);
	});
});

describe("seed", () => {
	const interviewId = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
	const saved = { ...LONG, interviewId, savedAt: NOW - 40_000 };

	it("takes code saved before the call", () => {
		const live = new LiveCode();
		live.seed(saved);
		expect(live.readChangeNote()).toBe(NOTE);
		expect(live.readForModel()).toEqual(numberCode(LONG));
	});

	it("takes nothing when none is saved", () => {
		const live = new LiveCode();
		live.seed(null);
		expect(live.readChangeNote()).toBeNull();
	});

	it("never replaces code the page has already sent", () => {
		const live = holding(EDITED);
		live.seed(saved);
		expect(live.readForModel()).toEqual(numberCode(EDITED));
	});
});

describe("loadLiveCode", () => {
	it("starts from the interview's code in D1", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({ ...LONG, interviewId, savedAt: NOW });
		const { live } = await listening(interviewId);
		expect(live.readForModel()).toEqual(numberCode(LONG));
	});

	it("starts with none when D1 has none", async () => {
		const { live } = await listening(seededInterview(FILE).interviewId);
		expect(live.readChangeNote()).toBeNull();
	});

	it("takes the code the page sends", async () => {
		const { live, deliver } = await listening(seededInterview(FILE).interviewId);
		const go: Code = { language: "go", code: "package main" };
		deliver(JSON.stringify(go));
		await vi.waitFor(() => expect(live.readChangeNote()).toBe(NOTE));
		expect(live.readForModel()).toEqual(numberCode(go));
	});

	it.each([
		["text that is not JSON", "{"],
		["JSON that is not code", JSON.stringify({ language: "cobol", code: "" })],
	])("logs and ignores %s", async (_, text) => {
		const warn = vi.spyOn(log(), "warn");
		const { live, deliver } = await listening(seededInterview(FILE).interviewId);
		deliver(text);
		await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
		expect(live.readChangeNote()).toBeNull();
	});
});

describe("buildReadSolutionTool", () => {
	/** The editor as the candidate's page answers a read: EDITED, lines 4 to 9 selected. */
	const ON_SCREEN = { ...EDITED, selection: { start: 4, end: 9 } };

	/** A room with the candidate in it, whose page answers the agent's read with `performRpc`. */
	function answering(performRpc: () => Promise<string>): Room {
		return made(Room.prototype, {
			remoteParticipants: new Map([["candidate", participant([])]]),
			localParticipant: { performRpc },
		});
	}

	it("reads the last snapshot in a room with no candidate, and marks it as read", async () => {
		const live = holding(LONG);
		const tool = buildReadSolutionTool(
			live,
			made(Room.prototype, { remoteParticipants: new Map() }),
		);
		expect(tool.name).toBe("read-solution");
		expect(await tool.execute({}, toolOptions())).toEqual(numberCode(LONG));
		expect(live.readChangeNote()).toBeNull();
	});

	it("reads the last snapshot in a room the agent has left", async () => {
		const room = made(Room.prototype, {
			remoteParticipants: new Map([["candidate", participant([])]]),
		});
		expect(await buildReadSolutionTool(holding(LONG), room).execute({}, toolOptions())).toEqual(
			numberCode(LONG),
		);
	});

	it("reads the editor as the page shows it, over the last snapshot, with the lines selected", async () => {
		const live = holding(LONG);
		const performRpc = vi.fn(async () => JSON.stringify(ON_SCREEN));
		const tool = buildReadSolutionTool(live, answering(performRpc));

		expect(await tool.execute({}, toolOptions())).toEqual({
			...numberCode(EDITED),
			selected: { start: 4, end: 9 },
		});
		expect(performRpc).toHaveBeenCalledWith(
			expect.objectContaining({ method: READ_CODE_METHOD, payload: "" }),
		);
		expect(live.readChangeNote()).toBeNull();
		expect(await tool.execute({}, toolOptions())).toBe(
			"unchanged since your last read; lines 4-9 selected",
		);
	});

	it("gives no lines selected when the page has none", async () => {
		const performRpc = async () => JSON.stringify({ ...EDITED, selection: null });
		const tool = buildReadSolutionTool(new LiveCode(), answering(performRpc));

		expect(await tool.execute({}, toolOptions())).toEqual(numberCode(EDITED));
	});

	it("logs a page that does not answer, and reads the last snapshot", async () => {
		const warn = vi.spyOn(log(), "warn");
		const performRpc = async () => Promise.reject(new Error("Response timeout"));
		const tool = buildReadSolutionTool(holding(LONG), answering(performRpc));

		expect(await tool.execute({}, toolOptions())).toEqual(numberCode(LONG));
		expect(warn).toHaveBeenCalledOnce();
	});

	it("logs an answer that is not an editor's code, and reads the last snapshot", async () => {
		const warn = vi.spyOn(log(), "warn");
		const tool = buildReadSolutionTool(
			holding(LONG),
			answering(async () => "{"),
		);

		expect(await tool.execute({}, toolOptions())).toEqual(numberCode(LONG));
		expect(warn).toHaveBeenCalledOnce();
	});
});

describe("buildHighlightCodeTool", () => {
	/** A room that keeps what the agent publishes in it. */
	function publishing() {
		const publishData = vi.fn(async () => {});
		return { room: made(Room.prototype, { localParticipant: { publishData } }), publishData };
	}

	it("tells the page the lines, and answers so the model speaks on", async () => {
		const { room, publishData } = publishing();
		const tool = buildHighlightCodeTool(read(), room);
		expect(tool.name).toBe("highlight-code");
		expect(await tool.execute({ start: 7, end: 8 }, toolOptions())).toEqual({ shown: true });
		const message = new TextEncoder().encode(JSON.stringify({ start: 7, end: 8 }));
		expect(publishData).toHaveBeenCalledExactlyOnceWith(message, {
			reliable: true,
			topic: HIGHLIGHT_TOPIC,
		});
	});

	it("answers without waiting for the send", async () => {
		const publishData = vi.fn(() => new Promise<void>(() => {}));
		const room = made(Room.prototype, { localParticipant: { publishData } });
		const shown = await buildHighlightCodeTool(read(), room).execute(
			{ start: 7, end: 8 },
			toolOptions(),
		);
		expect(shown).toEqual({ shown: true });
		expect(publishData).toHaveBeenCalledOnce();
	});

	it("drops a send that fails, trying once", async () => {
		const publishData = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("dropped"));
		const room = made(Room.prototype, { localParticipant: { publishData } });
		const shown = await buildHighlightCodeTool(read(), room).execute(
			{ start: 7, end: 8 },
			toolOptions(),
		);
		expect(shown).toEqual({ shown: true });
		expect(publishData).toHaveBeenCalledOnce();
	});

	it("tells nothing when it refuses", async () => {
		const { room, publishData } = publishing();
		const tool = buildHighlightCodeTool(holding(LONG), room);
		await expect(tool.execute({ start: 7, end: 8 }, toolOptions())).rejects.toThrow(
			"call read-solution",
		);
		expect(publishData).not.toHaveBeenCalled();
	});

	it("answers even in a room the agent has left", async () => {
		const tool = buildHighlightCodeTool(read(), made(Room.prototype, {}));
		expect(await tool.execute({ start: 1, end: 1 }, toolOptions())).toEqual({ shown: true });
	});
});
