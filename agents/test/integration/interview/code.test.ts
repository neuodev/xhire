/**
 * The candidate's code over a real room on the local LiveKit, sent as the page sends it, and a real
 * D1 file. Needs the local stack running.
 */
import { randomUUID } from "node:crypto";
import { log } from "@livekit/agents";
import { type Room, RoomEvent } from "@livekit/rtc-node";
import { migratedFile, seededInterview } from "@test/db";
import { joined, toolOptions } from "@test/livekit";
import { CODE_TOPIC, HIGHLIGHT_TOPIC, READ_CODE_METHOD } from "@xhire/common";
import type { Code } from "@xhire/db/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

/** How long a message may take to arrive, in ms. */
const ARRIVAL_MS = 10_000;

/** Twelve lines of Python, and the same with its first line changed. */
const LONG: Code = {
	language: "python",
	code: Array.from({ length: 12 }, (_, line) => `value_${line} = ${line}`).join("\n"),
};
const EDITED: Code = { ...LONG, code: LONG.code.replace("value_0 = 0", "value_0 = 100") };

/** The agent and the candidate, in a room of their own. */
let agent: Room;
let candidate: Room;

/** Sends `text` on the code's topic, as the page does. */
async function send(text: string): Promise<void> {
	await candidate.localParticipant?.sendText(text, { topic: CODE_TOPIC });
}

/** Sends `code` and waits until `live` holds it, unread. */
async function delivered(live: LiveCode, code: Code): Promise<void> {
	await send(JSON.stringify(code));
	await vi.waitFor(() => expect(live.readChangeNote()).not.toBeNull(), { timeout: ARRIVAL_MS });
}

beforeAll(async () => {
	const name = `integration-${randomUUID()}`;
	agent = await joined(name, "agent");
	candidate = await joined(name, "candidate");
	/** The candidate in the agent's room, so the agent has someone to ask for the editor. */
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
	it("reads the editor as the candidate's page shows it, the lines selected with it", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		const onScreen = { ...EDITED, selection: { start: 4, end: 9 } };
		candidate.localParticipant?.registerRpcMethod(READ_CODE_METHOD, async () =>
			JSON.stringify(onScreen),
		);

		const read = await buildReadSolutionTool(live, agent).execute({}, toolOptions());
		candidate.localParticipant?.unregisterRpcMethod(READ_CODE_METHOD);

		expect(read).toEqual({ ...numberCode(EDITED), selected: { start: 4, end: 9 } });
		expect(live.readChangeNote()).toBeNull();
	});

	it("reads the code the candidate sends when their page does not answer", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		const tool = buildReadSolutionTool(live, agent);

		expect(live.readChangeNote()).toBeNull();
		expect(await tool.execute({}, toolOptions())).toBe(
			"the candidate has not written any code yet",
		);

		await delivered(live, LONG);
		expect(await tool.execute({}, toolOptions())).toEqual(numberCode(LONG));
		expect(live.readChangeNote()).toBeNull();
		expect(await tool.execute({}, toolOptions())).toBe("unchanged since your last read");

		await delivered(live, EDITED);
		expect(await tool.execute({}, toolOptions())).toEqual(numberCode(EDITED));

		const ruby: Code = { ...EDITED, language: "ruby" };
		await delivered(live, ruby);
		expect(await tool.execute({}, toolOptions())).toEqual(numberCode(ruby));
	});

	it("points the candidate's page at the lines the model names", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		await delivered(live, LONG);
		live.readForModel();

		const messages: unknown[] = [];
		candidate.on(RoomEvent.DataReceived, (payload, _from, _kind, topic) => {
			if (topic === HIGHLIGHT_TOPIC) messages.push(JSON.parse(new TextDecoder().decode(payload)));
		});
		const shown = await buildHighlightCodeTool(live, agent).execute(
			{ start: 7, end: 8 },
			toolOptions(),
		);

		expect(shown).toEqual({ shown: true });
		await vi.waitFor(() => expect(messages).toEqual([{ start: 7, end: 8 }]), {
			timeout: ARRIVAL_MS,
		});
	});

	it("reads code cleared, then the code written after it", async () => {
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		await delivered(live, { language: "go", code: "" });
		expect(live.readForModel()).toBe("the candidate's go code is empty");

		const short: Code = { language: "go", code: "a" };
		await delivered(live, short);
		expect(live.readForModel()).toEqual(numberCode(short));
	});

	it("logs and ignores what is not code, and takes the code after it", async () => {
		const warn = vi.spyOn(log(), "warn");
		const live = await loadLiveCode(agent, seededInterview(FILE).interviewId);
		await send("{");
		await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce(), { timeout: ARRIVAL_MS });
		expect(live.readChangeNote()).toBeNull();
		await delivered(live, LONG);
	});
});

describe("from D1", () => {
	it("starts from the code saved before the call", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({ ...LONG, interviewId, savedAt: Date.now() });
		const live = await loadLiveCode(agent, interviewId);
		expect(live.readChangeNote()).toBe("The code changed since your last read.");
		expect(live.readForModel()).toEqual(numberCode(LONG));
	});

	it("never replaces code the page has already sent", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({ ...LONG, interviewId, savedAt: Date.now() });
		const saved = await models.interviews.readCode(interviewId);
		const live = new LiveCode();
		live.receive(EDITED);
		live.seed(saved);
		expect(live.readForModel()).toEqual(numberCode(EDITED));
	});
});
