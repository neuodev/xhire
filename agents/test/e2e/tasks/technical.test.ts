/**
 * The candidate's code through a whole technical interview, on the local LiveKit and a real D1
 * file: the page's stream, the note before each reply that carries the code, highlight-code, and a
 * rejoin after a dropped call. The test reads the note and the tools as Claude would, so no paid
 * model is called. Needs the local stack running.
 */
import { randomUUID } from "node:crypto";
import { AgentSession, log } from "@livekit/agents";
import { type Room, RoomEvent } from "@livekit/rtc-node";
import { migratedFile, QUESTION, seededInterview, seededInvitation } from "@test/db";
import { jobOf, joined, made, toolOptions } from "@test/livekit";
import {
	type ApplicationId,
	CODE_TOPIC,
	DEFAULT_SETUP,
	HIGHLIGHT_TOPIC,
	type Highlight,
	type InterviewId,
} from "@xhire/common";
import type { EditorCode } from "@xhire/db/node";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { models } from "@/database";
import { numberCode } from "@/interview/code";
import type { Plan } from "@/tasks";
import { technical } from "@/tasks/technical";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The candidate's devices in the note: they joined the room, but publish neither. */
const DEVICES = "Microphone: off. Camera: off.";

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

/** The note with `code` in it, in `language`, as the model reads it. */
function noting(language: string, code: string): string {
	return `${DEVICES}\n\nThe candidate's ${language} code:\n<candidate-code>\n${numberCode(code)}\n</candidate-code>`;
}

/** The room's name, the candidate, and the agents that held their call. */
const ROOM = `e2e-${randomUUID()}`;
let candidate: Room;
const agents: Room[] = [];

/** An agent joining ROOM with the plan of this interview, as main.ts prepares it. */
async function joining(seeded: {
	applicationId: ApplicationId;
	interviewId: InterviewId;
}): Promise<Plan> {
	const room = await joined(ROOM, `agent-${agents.length}`);
	agents.push(room);
	return technical.prepare(jobOf(room).ctx, {
		task: "technical-interview",
		deployment: "main",
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		candidate: { name: "Galal" },
	});
}

/** The model's highlight-code, read from the plan. */
function highlighting(plan: Plan): (lines: Highlight) => Promise<unknown> {
	const tool = plan.tools.at(0);
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should point at code");
	return (lines) => tool.execute(lines, toolOptions());
}

/** What the page streams as the candidate types. */
async function send(text: string): Promise<void> {
	await candidate.localParticipant?.sendText(text, { topic: CODE_TOPIC });
}

/** Waits until the note before the next reply is `note`. */
async function noted(plan: Plan, note: string): Promise<void> {
	await vi.waitFor(() => expect(plan.readContext?.()).toBe(note), { timeout: ARRIVAL_MS });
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
	plan.onStart?.(made(AgentSession.prototype, {}));

	expect(plan.instructions).toContain(QUESTION.statement);
	expect(plan.instructions).not.toContain(QUESTION.solution);
	expect(plan.readContext?.()).toBe(`${DEVICES}\n\nThe candidate has not written any code yet.`);

	await send(JSON.stringify(LONG));
	await noted(plan, noting("python", LONG.code));

	const warn = vi.spyOn(log(), "warn");
	await send("{");
	await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce(), { timeout: ARRIVAL_MS });
	expect(plan.readContext?.()).toBe(noting("python", LONG.code));

	await send(JSON.stringify(EDITED));
	await noted(plan, noting("python", EDITED.code));

	await send(JSON.stringify({ ...EDITED, language: "ruby", code: "", version: VERSION + 2 }));
	await noted(plan, `${DEVICES}\n\nThe candidate's ruby code is empty.`);

	await models.interviews.saveCode({
		language: LONG.language,
		code: LONG.code,
		interviewId: seeded.interviewId,
		savedAt: Date.now(),
	});
	const rejoined = await joining(seeded);
	expect(rejoined.readContext?.()).toBe(noting("python", LONG.code));
	await expect(highlighting(rejoined)({ start: 1, end: 1 })).rejects.toThrow(
		"Their editor is not on their screen yet",
	);
});

it("points the candidate's page at the lines the model was given, in their version", async () => {
	const plan = await joining(seededInterview(FILE));
	await send(JSON.stringify(LONG));
	await noted(plan, noting("python", LONG.code));

	const messages: unknown[] = [];
	candidate.on(RoomEvent.DataReceived, (payload, _from, _kind, topic) => {
		if (topic === HIGHLIGHT_TOPIC) messages.push(JSON.parse(new TextDecoder().decode(payload)));
	});

	expect(await highlighting(plan)({ start: 7, end: 8 })).toEqual({ shown: true });
	await vi.waitFor(() => expect(messages).toEqual([{ start: 7, end: 8, version: VERSION }]), {
		timeout: ARRIVAL_MS,
	});
});

it("saves the candidate's solutions, naive then optimized, as the model was given them", async () => {
	const seeded = seededInterview(FILE);
	const plan = await joining(seeded);
	const tool = plan.tools.at(1);
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should save solutions");
	const judged = { time: "O(n^2)", space: "O(1)", status: "working", notes: null } as const;

	await send(JSON.stringify(LONG));
	await noted(plan, noting("python", LONG.code));
	expect(await tool.execute({ approach: "naive", ...judged }, toolOptions())).toEqual({
		saved: true,
	});

	await send(JSON.stringify(EDITED));
	await noted(plan, noting("python", EDITED.code));
	await tool.execute({ approach: "optimized", ...judged, time: "O(n)" }, toolOptions());

	expect(await models.interviews.readSolutions(seeded.interviewId)).toEqual([
		expect.objectContaining({ approach: "naive", code: LONG.code }),
		expect.objectContaining({ approach: "optimized", code: EDITED.code, time: "O(n)" }),
	]);
});

it("refuses a job with no question", async () => {
	await expect(joining(seededInvitation(FILE))).rejects.toThrow("asks no question");
});
