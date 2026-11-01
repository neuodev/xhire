/**
 * The candidate's code over a real room on the local LiveKit, sent as the page sends it, and a real
 * D1 file. Needs the local stack running.
 */
import { randomUUID } from "node:crypto";
import { log } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import { migratedFile, seededInterview } from "@test/db";
import { joined, toolOptions } from "@test/livekit";
import { CODE_TOPIC } from "@xhire/common";
import type { Code } from "@xhire/db/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { MINUTE_MS } from "@/interview/clock";
import { LiveCode, liveCode, readSolution } from "@/interview/code";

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
	const lines = code.code.split("\n").length;
	await vi.waitFor(() => expect(live.note()).toContain(`${code.language}, ${lines} line`), {
		timeout: ARRIVAL_MS,
	});
}

beforeAll(async () => {
	const name = `integration-${randomUUID()}`;
	agent = await joined(name, "agent");
	candidate = await joined(name, "candidate");
});

afterAll(async () => {
	await Promise.all([agent.disconnect(), candidate.disconnect()]);
});

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	agent.unregisterTextStreamHandler(CODE_TOPIC);
});

describe("over a real room", () => {
	it("reads the code the candidate sends: whole, then its diff, then unchanged", async () => {
		const live = await liveCode(agent, seededInterview(FILE).interviewId);
		const tool = readSolution(live);

		expect(live.note()).toBeNull();
		expect(await tool.execute({}, toolOptions())).toBe(
			"the candidate has not written any code yet",
		);

		await delivered(live, LONG);
		expect(await tool.execute({}, toolOptions())).toEqual(LONG);
		expect(live.note()).toBeNull();
		expect(await tool.execute({}, toolOptions())).toBe("unchanged since your last read");

		await delivered(live, EDITED);
		expect(await tool.execute({}, toolOptions())).toEqual({
			language: "python",
			diff: "-value_0 = 0\n+value_0 = 100\n value_1 = 1\n value_2 = 2",
		});

		const ruby: Code = { ...EDITED, language: "ruby" };
		await delivered(live, ruby);
		expect(await tool.execute({}, toolOptions())).toEqual(ruby);
	});

	it("reads code cleared, then code a whole diff would not shorten", async () => {
		const live = await liveCode(agent, seededInterview(FILE).interviewId);
		await send(JSON.stringify({ language: "go", code: "" }));
		await vi.waitFor(() => expect(live.note()).toContain("go, empty"), { timeout: ARRIVAL_MS });
		expect(live.read()).toBe("the candidate's go code is empty");

		const short: Code = { language: "go", code: "a" };
		await delivered(live, short);
		expect(live.read()).toEqual(short);
	});

	it("logs and ignores what is not code, and takes the code after it", async () => {
		const warn = vi.spyOn(log(), "warn");
		const live = await liveCode(agent, seededInterview(FILE).interviewId);
		await send("{");
		await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce(), { timeout: ARRIVAL_MS });
		expect(live.note()).toBeNull();
		await delivered(live, LONG);
	});
});

describe("from D1", () => {
	it("starts from the code saved before the call", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({
			...LONG,
			interviewId,
			savedAt: Date.now() - 2 * MINUTE_MS,
		});
		const live = await liveCode(agent, interviewId);
		expect(live.note()).toBe("The code changed 2 minutes ago: python, 12 lines.");
		expect(live.read()).toEqual(LONG);
	});

	it("never replaces code the page has already sent", async () => {
		const { interviewId } = seededInterview(FILE);
		await models.interviews.saveCode({ ...LONG, interviewId, savedAt: Date.now() });
		const saved = await models.interviews.code(interviewId);
		const live = new LiveCode();
		live.receive(EDITED, Date.now());
		live.seed(saved);
		expect(live.read()).toEqual(EDITED);
	});
});
