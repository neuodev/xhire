/**
 * The candidate's code over a real room on the local LiveKit, streamed as the page streams it, and a
 * real D1 file. Needs the local stack running.
 */
import { randomUUID } from "node:crypto";
import { log } from "@livekit/agents";
import { type Room, RoomEvent } from "@livekit/rtc-node";
import { migratedFile, seededInterview } from "@test/db";
import { joined, toolOptions } from "@test/livekit";
import { CODE_TOPIC, HIGHLIGHT_TOPIC } from "@xhire/common";
import type { EditorCode } from "@xhire/db/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import {
	buildHighlightCodeTool,
	buildSaveSolutionTool,
	LiveCode,
	loadLiveCode,
	numberCode,
} from "@/interview/code";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** How long a message may take to arrive, in ms. */
const ARRIVAL_MS = 10_000;

/** When the page streamed LONG, in ms since the epoch: 2026-10-31 12:00 UTC. */
const VERSION = Date.UTC(2026, 9, 31, 12);

/** Twelve lines of Python, and the same with its first line changed, a version later. */
const LONG: EditorCode = {
	language: "python",
	code: Array.from({ length: 12 }, (_, line) => `value_${line} = ${line}`).join("\n"),
	selection: null,
	version: VERSION,
};
const EDITED: EditorCode = {
	...LONG,
	code: LONG.code.replace("value_0 = 0", "value_0 = 100"),
	version: VERSION + 1,
};

/** The note before any code. */
const NO_CODE = "The candidate has not written any code yet.";

/** The agent and the candidate, in a room of their own. */
let agent: Room;
let candidate: Room;

/** Sends `text` on the code's topic, as the page does. */
async function send(text: string): Promise<void> {
	await candidate.localParticipant?.sendText(text, { topic: CODE_TOPIC });
}

/** Streams `editor` and waits until `live` gives the model its code. */
async function delivered(live: LiveCode, editor: EditorCode, line: string): Promise<void> {
	await send(JSON.stringify(editor));
	await vi.waitFor(() => expect(live.describeForModel()).toContain(line), {
		timeout: ARRIVAL_MS,
	});
}

beforeAll(async () => {
	const name = `integration-${randomUUID()}`;
	agent = await joined(name, "agent");
	candidate = await joined(name, "candidate");
	await vi.waitFor(() => expect(agent.remoteParticipants.size).toBe(1), { timeout: ARRIVAL_MS });
});

afterAll(async () => {
	await Promise.all([agent.disconnect(), candidate.disconnect()]);
});

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	agent.unregisterTextStreamHandler(CODE_TOPIC);
});

describe("over a real room", () => {
	it("gives the model the code the page streams, the latest each time", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		expect(live.describeForModel()).toBe(NO_CODE);

		await delivered(live, LONG, "1: value_0 = 0");
		await delivered(live, { ...EDITED, selection: { start: 4, end: 9 } }, "1: value_0 = 100");
		expect(live.describeForModel()).toContain("lines 4-9 selected");
	});

	it("points the candidate's page at the lines the model names, in the version it was given", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		await delivered(live, LONG, "1: value_0 = 0");

		const messages: unknown[] = [];
		candidate.on(RoomEvent.DataReceived, (payload, _from, _kind, topic) => {
			if (topic === HIGHLIGHT_TOPIC) messages.push(JSON.parse(new TextDecoder().decode(payload)));
		});
		const shown = await buildHighlightCodeTool(live, agent).execute(
			{ start: 7, end: 8 },
			toolOptions(),
		);

		expect(shown).toEqual({ shown: true });
		await vi.waitFor(() => expect(messages).toEqual([{ start: 7, end: 8, version: VERSION }]), {
			timeout: ARRIVAL_MS,
		});
	});

	it("refuses lines before the model was given code, and lines the code lacks", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		const tool = buildHighlightCodeTool(live, agent);
		await expect(tool.execute({ start: 1, end: 1 }, toolOptions())).rejects.toThrow(
			"no code to highlight yet",
		);

		await delivered(live, LONG, "1: value_0 = 0");
		await expect(tool.execute({ start: 12, end: 13 }, toolOptions())).rejects.toThrow(
			"Invalid lines: use 1 to 12",
		);
	});

	it("saves the code the page streamed as a solution, once the model was given it", async () => {
		const { interviewId } = seededInterview(FILE);
		const live = await loadLiveCode(agent, interviewId);
		const tool = buildSaveSolutionTool(live, interviewId);
		const judged = {
			approach: "optimized",
			time: "O(n)",
			space: "O(n)",
			status: "incomplete",
			notes: null,
		} as const;
		await expect(tool.execute(judged, toolOptions())).rejects.toThrow("no code to save yet");

		await delivered(live, LONG, "1: value_0 = 0");
		expect(await tool.execute(judged, toolOptions())).toEqual({ saved: true });

		expect(await models.interviews.readSolutions(interviewId)).toEqual([
			expect.objectContaining({ ...judged, language: "python", code: LONG.code }),
		]);
	});

	it("says the code is empty once cleared, then gives the code written after it", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		await send(JSON.stringify({ ...LONG, language: "go", code: "" }));
		await vi.waitFor(
			() => expect(live.describeForModel()).toBe("The candidate's go code is empty."),
			{ timeout: ARRIVAL_MS },
		);
		await delivered(live, { ...EDITED, language: "go", code: "a" }, "1: a");
	});

	it("logs and ignores what is not an editor, and takes the editor after it", async () => {
		const warn = vi.spyOn(log(), "warn");
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		await send("{");
		await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce(), { timeout: ARRIVAL_MS });
		expect(live.describeForModel()).toBe(NO_CODE);
		await delivered(live, LONG, "1: value_0 = 0");
	});
});

describe("from D1", () => {
	it("starts from the code saved before the call", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({
			language: LONG.language,
			code: LONG.code,
			interviewId,
			savedAt: Date.now(),
		});
		const live = await loadLiveCode(agent, interviewId);
		expect(live.describeForModel()).toContain(numberCode(LONG.code));
		await expect(
			buildHighlightCodeTool(live, agent).execute({ start: 1, end: 1 }, toolOptions()),
		).rejects.toThrow("Their editor is not on their screen yet");
	});

	it("never replaces code the page has already sent", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({
			language: LONG.language,
			code: LONG.code,
			interviewId,
			savedAt: Date.now(),
		});
		const saved = await models.interviews.readCode(interviewId);
		const live = new LiveCode();
		live.receive(EDITED);
		live.seed(saved);
		expect(live.describeForModel()).toContain("1: value_0 = 100");
	});
});
