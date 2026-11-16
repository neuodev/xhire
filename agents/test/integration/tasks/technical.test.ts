/**
 * The technical interview's plan on a real room on the local LiveKit and a real D1 file. Needs the
 * local stack running.
 */
import { randomUUID } from "node:crypto";
import { AgentSession } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import { migratedFile, QUESTION, seededInterview, seededInvitation } from "@test/db";
import { jobOf, joined, made } from "@test/livekit";
import {
	type ApplicationId,
	CODE_TOPIC,
	DEFAULT_SETUP,
	type InterviewId,
	type TaskMetadata,
} from "@xhire/common";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { models } from "@/database";
import { technical } from "@/tasks/technical";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The note's words on the devices of a room no candidate has joined: nothing published. */
const NO_DEVICES = "Microphone: off. Camera: off.";

/** The agent's room. */
let room: Room;

/** A technical call's dispatch for a seeded interview. */
function dispatch(seeded: {
	applicationId: ApplicationId;
	interviewId: InterviewId;
}): TaskMetadata<"technical-interview"> {
	return {
		task: "technical-interview",
		deployment: "main",
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		candidate: { name: null },
	};
}

beforeAll(async () => {
	room = await joined(`integration-${randomUUID()}`, "agent");
});

afterAll(async () => {
	await room.disconnect();
});

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	room.unregisterTextStreamHandler(CODE_TOPIC);
});

it("prepares the call from the job's question, without its solution", async () => {
	const plan = await technical.prepare(jobOf(room).ctx, dispatch(seededInterview(FILE)));
	expect(plan.instructions).toContain(QUESTION.statement);
	expect(plan.instructions).not.toContain(QUESTION.solution);
	expect(plan.tools.map((tool) => tool.id)).toEqual([
		"highlight-code",
		"save-solution",
		"end-interview",
	]);
	expect(plan.readContext?.()).toBe(`${NO_DEVICES}\n\nThe candidate has not written any code yet.`);
	plan.onStart?.(made(AgentSession.prototype, {}));
});

it("gives the code D1 holds in the note", async () => {
	const seeded = seededInterview(FILE);
	await models.interviews.saveCode({
		language: "go",
		code: "package main",
		interviewId: seeded.interviewId,
		savedAt: Date.now(),
	});
	const plan = await technical.prepare(jobOf(room).ctx, dispatch(seeded));
	expect(plan.readContext?.()).toBe(
		`${NO_DEVICES}\n\nThe candidate's go code:\n<candidate-code>\n1: package main\n</candidate-code>`,
	);
});

it("throws when the job asks no question", async () => {
	const seeded = seededInvitation(FILE);
	await expect(technical.prepare(jobOf(room).ctx, dispatch(seeded))).rejects.toThrow(
		"asks no question",
	);
});
