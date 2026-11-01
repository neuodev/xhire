/**
 * The candidate's code through a whole technical interview, on the local LiveKit and a real D1
 * file: the page's stream, the note before each reply, read-solution, and a rejoin after a dropped
 * call. The test reads the note and the tool as Claude would, so no paid model is called. Needs the
 * local stack running.
 */
import { randomUUID } from "node:crypto";
import { AgentSession, log } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import { migratedFile, QUESTION, seededInterview, seededInvitation } from "@test/db";
import { jobOf, joined, made, toolOptions } from "@test/livekit";
import { CODE_TOPIC, DEFAULT_VOICE } from "@xhire/common";
import type { Code } from "@xhire/db/node";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { models } from "@/database";
import { MINUTE_MS } from "@/interview/clock";
import { LiveCode, readSolution } from "@/interview/code";
import type { Plan } from "@/tasks";
import { technical } from "@/tasks/technical";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The note before a reply while the code has not changed. */
const UNCHANGED = "The code has not changed since your last read.";

/** How long a message may take to arrive, in ms. */
const ARRIVAL_MS = 10_000;

/** Twelve lines of Python, and the same with its first line changed. */
const LONG: Code = {
	language: "python",
	code: Array.from({ length: 12 }, (_, line) => `value_${line} = ${line}`).join("\n"),
};
const EDITED: Code = { ...LONG, code: LONG.code.replace("value_0 = 0", "value_0 = 100") };

/** The room's name, the candidate, and the agents that held their call. */
const ROOM = `e2e-${randomUUID()}`;
let candidate: Room;
const agents: Room[] = [];

/** An agent joining the room with the plan of this interview, as main.ts prepares it. */
async function joining(seeded: { applicationId: string; interviewId: string }): Promise<Plan> {
	const room = await joined(ROOM, `agent-${agents.length}`);
	agents.push(room);
	return technical.prepare(jobOf(room).ctx, {
		task: "technical-interview",
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		locale: "en",
		voice: DEFAULT_VOICE.setup,
		candidate: { name: "Galal" },
	});
}

/** The model's read-solution, read from the plan. */
function reading(plan: Plan): () => Promise<unknown> {
	const tool = plan.tools.at(0);
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should read code");
	return () => tool.execute({}, toolOptions());
}

/** What the page sends after a snapshot. */
async function send(text: string): Promise<void> {
	await candidate.localParticipant?.sendText(text, { topic: CODE_TOPIC });
}

/** Waits until the note before the next reply says this. */
async function noted(plan: Plan, text: string): Promise<void> {
	await vi.waitFor(() => expect(plan.context?.()).toContain(text), { timeout: ARRIVAL_MS });
}

beforeAll(async () => {
	candidate = await joined(ROOM, "candidate");
});

afterAll(async () => {
	await Promise.all([candidate, ...agents].map((room) => room.disconnect()));
});

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
});

it("follows the code through a call, and picks it up again after a rejoin", async () => {
	const seeded = seededInterview(FILE);
	const plan = await joining(seeded);
	const read = reading(plan);
	plan.onStart?.(made(AgentSession.prototype, {}));

	expect(plan.instructions).toContain(QUESTION.statement);
	expect(plan.instructions).not.toContain(QUESTION.solution);
	expect(plan.context?.()).toBe(UNCHANGED);
	expect(await read()).toBe("the candidate has not written any code yet");

	await send(JSON.stringify(LONG));
	await noted(plan, "python, 12 lines.");
	expect(plan.context?.()).not.toContain(LONG.code);
	expect(await read()).toEqual(LONG);
	expect(plan.context?.()).toBe(UNCHANGED);
	expect(await read()).toBe("unchanged since your last read");

	const warn = vi.spyOn(log(), "warn");
	await send("{");
	await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce(), { timeout: ARRIVAL_MS });
	expect(plan.context?.()).toBe(UNCHANGED);

	await send(JSON.stringify(EDITED));
	await noted(plan, "python, 12 lines.");
	expect(await read()).toEqual({
		language: "python",
		diff: "-value_0 = 0\n+value_0 = 100\n value_1 = 1\n value_2 = 2",
	});

	const ruby: Code = { ...EDITED, language: "ruby" };
	await send(JSON.stringify(ruby));
	await noted(plan, "ruby, 12 lines.");
	expect(await read()).toEqual(ruby);

	await send(JSON.stringify({ language: "ruby", code: "" }));
	await noted(plan, "ruby, empty.");
	expect(await read()).toBe("the candidate's ruby code is empty");

	const short: Code = { language: "ruby", code: "a" };
	await send(JSON.stringify(short));
	await noted(plan, "ruby, 1 line.");
	expect(await read()).toEqual(short);

	await models.interviews.saveCode({
		...LONG,
		interviewId: seeded.interviewId,
		savedAt: Date.now() - 2 * MINUTE_MS,
	});
	const rejoined = await joining(seeded);
	expect(rejoined.context?.()).toContain("The code changed 2 minutes ago: python, 12 lines.");
	expect(await reading(rejoined)()).toEqual(LONG);
});

it("keeps code the page sent over code saved before the call", async () => {
	const { interviewId } = seededInterview(FILE);
	await models.interviews.saveCode({ ...LONG, interviewId, savedAt: Date.now() });
	const live = new LiveCode();
	live.receive(EDITED, Date.now());
	live.seed(await models.interviews.code(interviewId));
	expect(await readSolution(live).execute({}, toolOptions())).toEqual(EDITED);
});

it("refuses a job with no question", async () => {
	await expect(joining(seededInvitation(FILE))).rejects.toThrow("asks no question");
});
