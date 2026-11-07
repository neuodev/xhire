/**
 * The candidate's code through a whole technical interview, on the local LiveKit and a real D1
 * file: the page's stream, the note before each reply, read-solution, highlight-code, and a rejoin
 * after a dropped call. The test reads the note and the tools as Claude would, so no paid model is
 * called. Needs the local stack running.
 */
import { randomUUID } from "node:crypto";
import { AgentSession, log } from "@livekit/agents";
import { type Room, RoomEvent } from "@livekit/rtc-node";
import { migratedFile, QUESTION, seededInterview, seededInvitation } from "@test/db";
import { jobOf, joined, made, toolOptions } from "@test/livekit";
import {
	type ApplicationId,
	CODE_TOPIC,
	DEFAULT_VOICE,
	HIGHLIGHT_TOPIC,
	type Highlight,
	type InterviewId,
	READ_CODE_METHOD,
} from "@xhire/common";
import type { Code } from "@xhire/db/node";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { models } from "@/database";
import { buildReadSolutionTool, LiveCode, numberCode } from "@/interview/code";
import type { Plan } from "@/tasks";
import { technical } from "@/tasks/technical";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/**
 * The note before a reply while the code has not changed, with the candidate's devices: they joined
 * the room, but publish neither.
 */
const UNCHANGED = "The code has not changed since your last read. Microphone: off. Camera: off.";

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

/**
 * An agent joining room `name` (ROOM unless said) with the plan of this interview, as main.ts
 * prepares it.
 */
async function joining(
	seeded: { applicationId: ApplicationId; interviewId: InterviewId },
	name = ROOM,
): Promise<Plan> {
	const room = await joined(name, `agent-${agents.length}`);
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

/** The model's highlight-code, read from the plan. */
function highlighting(plan: Plan): (lines: Highlight) => Promise<unknown> {
	const tool = plan.tools.at(1);
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should point at code");
	return (lines) => tool.execute(lines, toolOptions());
}

/** What the page sends after a snapshot. */
async function send(text: string): Promise<void> {
	await candidate.localParticipant?.sendText(text, { topic: CODE_TOPIC });
}

/** The note before the next reply while the model has not read the code. */
const NOTE = "The code changed since your last read.";

/** Waits until the note is there before the next reply. */
async function noted(plan: Plan): Promise<void> {
	await vi.waitFor(() => expect(plan.readContext?.()).toContain(NOTE), { timeout: ARRIVAL_MS });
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
	expect(plan.readContext?.()).toBe(UNCHANGED);
	expect(await read()).toBe("the candidate has not written any code yet");

	await send(JSON.stringify(LONG));
	await noted(plan);
	expect(plan.readContext?.()).not.toContain(LONG.code);
	expect(await read()).toEqual(numberCode(LONG));
	expect(plan.readContext?.()).toBe(UNCHANGED);
	expect(await read()).toBe("unchanged since your last read");

	const warn = vi.spyOn(log(), "warn");
	await send("{");
	await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce(), { timeout: ARRIVAL_MS });
	expect(plan.readContext?.()).toBe(UNCHANGED);

	await send(JSON.stringify(EDITED));
	await noted(plan);
	await expect(highlighting(plan)({ start: 7, end: 8 })).rejects.toThrow("call read-solution");
	expect(await read()).toEqual(numberCode(EDITED));

	const ruby: Code = { ...EDITED, language: "ruby" };
	await send(JSON.stringify(ruby));
	await noted(plan);
	expect(await read()).toEqual(numberCode(ruby));

	await send(JSON.stringify({ language: "ruby", code: "" }));
	await noted(plan);
	expect(await read()).toBe("the candidate's ruby code is empty");

	const short: Code = { language: "ruby", code: "a" };
	await send(JSON.stringify(short));
	await noted(plan);
	expect(await read()).toEqual(numberCode(short));

	await models.interviews.saveCode({
		...LONG,
		interviewId: seeded.interviewId,
		savedAt: Date.now(),
	});
	const rejoined = await joining(seeded);
	expect(rejoined.readContext?.()).toContain(NOTE);
	expect(await reading(rejoined)()).toEqual(numberCode(LONG));
});

it("points the candidate's page at the lines the model read", async () => {
	const plan = await joining(seededInterview(FILE));
	await send(JSON.stringify(LONG));
	await noted(plan);
	await reading(plan)();

	const messages: unknown[] = [];
	candidate.on(RoomEvent.DataReceived, (payload, _from, _kind, topic) => {
		if (topic === HIGHLIGHT_TOPIC) messages.push(JSON.parse(new TextDecoder().decode(payload)));
	});

	expect(await highlighting(plan)({ start: 7, end: 8 })).toEqual({ shown: true });
	await vi.waitFor(() => expect(messages).toEqual([{ start: 7, end: 8 }]), {
		timeout: ARRIVAL_MS,
	});
});

it("keeps code the page sent over code saved before the call", async () => {
	const { interviewId } = seededInterview(FILE);
	await models.interviews.saveCode({ ...LONG, interviewId, savedAt: Date.now() });
	const live = new LiveCode();
	live.receive(EDITED);
	live.seed(await models.interviews.readCode(interviewId));
	/** A room of the agent's own, with no candidate's page to ask. */
	const alone = await joined(`e2e-${randomUUID()}`, "agent");
	agents.push(alone);
	expect(await buildReadSolutionTool(live, alone).execute({}, toolOptions())).toEqual(
		numberCode(EDITED),
	);
});

it("reads the editor as the candidate's page shows it, before any snapshot", async () => {
	const name = `e2e-${randomUUID()}`;
	const page = await joined(name, "candidate");
	agents.push(page);
	page.localParticipant?.registerRpcMethod(READ_CODE_METHOD, async () =>
		JSON.stringify({ ...LONG, selection: { start: 2, end: 3 } }),
	);
	const plan = await joining(seededInterview(FILE), name);

	expect(await reading(plan)()).toEqual({ ...numberCode(LONG), selected: { start: 2, end: 3 } });
	expect(plan.readContext?.()).toBe(UNCHANGED);
});

it("refuses a job with no question", async () => {
	await expect(joining(seededInvitation(FILE))).rejects.toThrow("asks no question");
});
