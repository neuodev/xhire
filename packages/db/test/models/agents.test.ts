import { newOrgId, newUserId } from "@test/fixtures";
import {
	asJobId,
	asSkillId,
	newEventId,
	newSessionId,
	type OrgId,
	type SessionId,
	type UserId,
} from "@xhire/common";
import { times } from "remeda";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Agents } from "@/models/agents";
import type { AgentBlock, AgentEvent, JobSnapshot, NewAgentSession } from "@/schemas/agents";

const agents = new Agents();

/** A recruiter's new session on the agent's page, started at `createdAt`. */
function newSession(orgId: OrgId, userId: UserId, createdAt = 1): NewAgentSession {
	return { id: newSessionId(), orgId, userId, createdAt };
}

/** A draft as a job block keeps it, with its first stage capped. */
const STAFF_ENGINEER: JobSnapshot = {
	id: asJobId("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c"),
	status: "draft",
	role: "Staff Engineer",
	description: null,
	seniority: "lead",
	employmentType: null,
	workplace: "remote",
	location: null,
	skills: [
		{
			id: asSkillId("3f2b8c1d-5e6a-4b7c-8d9e-0f1a2b3c4d5e"),
			name: { ar: null, en: "Go" },
			iconUrl: null,
		},
	],
	budget: {
		analysis: 150,
		screening: null,
		assessment: null,
		technical: null,
	},
	link: null,
};

/** The block as an event of the session, at `seq`, written at that time. */
function event(sessionId: SessionId, seq: number, block: AgentBlock): AgentEvent {
	return { id: newEventId(), sessionId, seq, block, createdAt: 100 + seq };
}

/**
 * One exchange with every kind of block: on a job's page, the recruiter asks to publish it, the
 * agent thinks and calls publish-job, the recruiter approves, the tool answers, the agent
 * replies, and the next turn fails.
 */
function exchange(sessionId: SessionId): AgentEvent[] {
	const blocks: AgentBlock[] = [
		{ kind: "job", job: STAFF_ENGINEER },
		{ kind: "user-message", text: "Publish this job" },
		{ kind: "thinking", text: "The draft has every field.", signature: "EqQBCkgIARABGAIi" },
		{ kind: "redacted-thinking", data: "EmwKAhgBEgy3va3" },
		{ kind: "tool-call", callId: "toolu_01", tool: "publish-job", input: { jobId: "j1" } },
		{ kind: "decision", callId: "toolu_01", approved: true },
		{
			kind: "tool-result",
			callId: "toolu_01",
			output: { link: "https://xhire.net/j/ab12" },
			failed: false,
		},
		{ kind: "assistant-message", text: "It's live." },
		{ kind: "error", reason: "failed" },
	];
	return blocks.map((block, index) => event(sessionId, index + 1, block));
}

describe("Agents", () => {
	it("opens a session once, a retry leaving it as it was", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const session = newSession(orgId, userId);

		await agents.open(session);
		await agents.open({ ...session, createdAt: 2 });

		expect(await agents.session({ orgId, userId, id: session.id })).toEqual({
			...session,
			title: null,
			updatedAt: 1,
		});
	});

	it("shows a session to its recruiter alone", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const session = newSession(orgId, userId);
		await agents.open(session);

		expect(await agents.session({ orgId, userId: newUserId(), id: session.id })).toBeNull();
		expect(await agents.session({ orgId: newOrgId(), userId, id: session.id })).toBeNull();
	});

	it("keeps every kind of block, and reads them back in order, from any place", async () => {
		const session = newSession(newOrgId(), newUserId());
		await agents.open(session);
		const events = exchange(session.id);

		await agents.append(events);

		expect(await agents.events({ sessionId: session.id, after: 0 })).toEqual(events);
		expect(await agents.events({ sessionId: session.id, after: 5 })).toEqual(events.slice(5));
	});

	it("keeps a block's fields in its body, and its kind in a column of its own", async () => {
		const session = newSession(newOrgId(), newUserId());
		await agents.open(session);
		const [first] = exchange(session.id);
		if (first === undefined) throw new Error("the exchange should have a first event");

		await agents.append([first]);

		const row = await db
			.selectFrom("agentEvents")
			.select(["kind", "body"])
			.where("id", "=", first.id)
			.executeTakeFirstOrThrow();
		expect(row).toEqual({ kind: "job", body: JSON.stringify({ job: STAFF_ENGINEER }) });
	});

	it("adds nothing twice when a write is retried", async () => {
		const session = newSession(newOrgId(), newUserId());
		await agents.open(session);
		const events = exchange(session.id);

		await agents.append(events);
		await agents.append(events);

		expect(await agents.events({ sessionId: session.id, after: 0 })).toHaveLength(events.length);
	});

	/** 30 events × 6 columns = 180 parameters: more than one statement binds on D1 (100). */
	it("adds more events than one statement binds, in order, and moves the session to the last", async () => {
		const session = newSession(newOrgId(), newUserId());
		await agents.open(session);
		const events = times(30, (index) =>
			event(session.id, index + 1, { kind: "assistant-message", text: `Step ${index + 1}` }),
		);

		await agents.append(events);

		expect(await agents.events({ sessionId: session.id, after: 0 })).toEqual(events);
		const moved = await db
			.selectFrom("agentSessions")
			.select("updatedAt")
			.where("id", "=", session.id)
			.executeTakeFirst();
		expect(moved).toEqual({ updatedAt: 130 });
	});

	it("fails a different event at a place taken, keeping none of the batch", async () => {
		const session = newSession(newOrgId(), newUserId());
		await agents.open(session);
		const [first, second] = exchange(session.id);
		if (first === undefined || second === undefined) throw new Error("two events expected");
		await agents.append([first]);

		const clash = { ...second, seq: first.seq };
		const after = event(session.id, 2, { kind: "assistant-message", text: "Hello" });
		await expect(agents.append([after, clash])).rejects.toThrow();

		expect(await agents.events({ sessionId: session.id, after: 0 })).toEqual([first]);
	});

	it("adds nothing for no events, and refuses events of two sessions at once", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const one = newSession(orgId, userId);
		const other = newSession(orgId, userId);
		await Promise.all([agents.open(one), agents.open(other)]);

		await agents.append([]);
		const mixed = [
			event(one.id, 1, { kind: "user-message", text: "Hi" }),
			event(other.id, 1, { kind: "user-message", text: "Hi" }),
		];
		await expect(agents.append(mixed)).rejects.toThrow("not all of one session");

		expect(await agents.events({ sessionId: one.id, after: 0 })).toEqual([]);
	});

	it("moves the session's latest event on, never back", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const session = newSession(orgId, userId);
		await agents.open(session);
		const events = exchange(session.id);

		await agents.append(events);
		await agents.append([
			{ ...event(session.id, 99, { kind: "user-message", text: "Hi" }), createdAt: 50 },
		]);

		const read = await agents.session({ orgId, userId, id: session.id });
		expect(read?.updatedAt).toBe(109);
	});

	it("lists the recruiter's sessions, the one with the latest event first", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const older = newSession(orgId, userId, 1);
		const newer = newSession(orgId, userId, 2);
		const someoneElses = newSession(orgId, newUserId(), 3);
		await Promise.all([older, newer, someoneElses].map((session) => agents.open(session)));
		await agents.append([event(older.id, 1, { kind: "user-message", text: "Hi" })]);

		const all = await agents.sessions({ orgId, userId, limit: 10, after: null });

		expect(all.items.map((session) => session.id)).toEqual([older.id, newer.id]);
		expect(all.next).toBeNull();
	});

	it("pages the sessions after a cursor, until the last page has none", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const sessions = [1, 2, 3, 4, 5].map((createdAt) => newSession(orgId, userId, createdAt));
		await Promise.all(sessions.map((session) => agents.open(session)));
		const latestFirst = [...sessions].reverse().map((session) => session.id);

		const first = await agents.sessions({ orgId, userId, limit: 2, after: null });
		const second = await agents.sessions({ orgId, userId, limit: 2, after: first.next });
		const last = await agents.sessions({ orgId, userId, limit: 2, after: second.next });

		expect(first.items.map((session) => session.id)).toEqual(latestFirst.slice(0, 2));
		expect(second.items.map((session) => session.id)).toEqual(latestFirst.slice(2, 4));
		expect(last.items.map((session) => session.id)).toEqual(latestFirst.slice(4));
		expect(last.next).toBeNull();
	});

	it("pages sessions that moved at the same time by their id, none twice", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const sessions = [1, 1, 1].map((createdAt) => newSession(orgId, userId, createdAt));
		await Promise.all(sessions.map((session) => agents.open(session)));

		const first = await agents.sessions({ orgId, userId, limit: 2, after: null });
		const rest = await agents.sessions({ orgId, userId, limit: 2, after: first.next });

		const paged = [...first.items, ...rest.items].map((session) => session.id);
		expect(paged).toEqual(sessions.map((session) => session.id).sort());
		expect(rest.next).toBeNull();
	});

	it("refuses a cursor that is not one of its pages'", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const forged = btoa(JSON.stringify({ updatedAt: 1 }));

		await expect(agents.sessions({ orgId, userId, limit: 2, after: forged })).rejects.toThrow();
		await expect(agents.sessions({ orgId, userId, limit: 2, after: "" })).rejects.toThrow();
	});

	it("carries on with the latest session whose last turn did not fail", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const fine = newSession(orgId, userId, 1);
		const failed = newSession(orgId, userId, 2);
		await Promise.all([fine, failed].map((session) => agents.open(session)));
		await agents.append([event(fine.id, 1, { kind: "assistant-message", text: "Done." })]);
		await agents.append(exchange(failed.id));

		const resumable = await agents.resumable({ orgId, userId });

		const latest = await agents.sessions({ orgId, userId, limit: 1, after: null });
		expect(latest.items.at(0)?.id).toBe(failed.id);
		expect(resumable?.id).toBe(fine.id);
	});

	it("carries on with a session that failed once it has gone on, and with none of only failures", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const session = newSession(orgId, userId);
		await agents.open(session);
		await agents.append(exchange(session.id));

		expect(await agents.resumable({ orgId, userId })).toBeNull();

		await agents.append([event(session.id, 20, { kind: "user-message", text: "Try again" })]);

		expect((await agents.resumable({ orgId, userId }))?.id).toBe(session.id);
	});

	it("carries on with a session that has no events yet", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const session = newSession(orgId, userId);
		await agents.open(session);

		expect((await agents.resumable({ orgId, userId }))?.id).toBe(session.id);
	});

	it("names a session", async () => {
		const orgId = newOrgId();
		const userId = newUserId();
		const session = newSession(orgId, userId);
		await agents.open(session);

		await agents.name(session.id, "  Publishing Staff Engineer ");

		const read = await agents.session({ orgId, userId, id: session.id });
		expect(read?.title).toBe("Publishing Staff Engineer");
		await expect(agents.name(session.id, " ")).rejects.toThrow();
	});
});
