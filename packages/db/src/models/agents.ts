import { type OrgId, type SessionId, SessionIdSchema, type UserId } from "@xhire/common";
import { sql } from "kysely";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { cutPage, decodeCursor } from "@/cursor";
import { batch, chunked, db } from "@/db";
import {
	AGENT_BLOCK_KINDS,
	type AgentBlock,
	type AgentBlockKind,
	AgentBlockSchema,
	type AgentEvent,
	AgentEventSchema,
	type AgentSession,
	AgentSessionSchema,
	type NewAgentSession,
} from "@/schemas/agents";
import { CursorSchema, type Page } from "@/schemas/page";

/** What a page of sessions' cursor holds: the last session's sort keys (see Agents.sessions). */
const SessionCursorSchema = z.strictObject({ updatedAt: z.number().int(), id: SessionIdSchema });

/**
 * A recruiter's sessions with our agent, and the events of each. The workflow running a session
 * writes them, from activities Temporal may retry, so each write is safe to run again; the web
 * reads them for the recruiter they belong to, and no one else.
 */
export class Agents {
	/** Starts a session, its latest event its start. Starting it again leaves it as it was. */
	async open(session: NewAgentSession): Promise<void> {
		const row = AgentSessionSchema.omit({ title: true, updatedAt: true }).parse(session);
		await db
			.insertInto("agentSessions")
			.values({ ...row, title: null, updatedAt: row.createdAt })
			.onConflict((conflict) => conflict.column("id").doNothing())
			.execute();
	}

	/** One of the recruiter's sessions; null when there is none by that id, or it is not theirs. */
	async session({
		orgId,
		userId,
		id,
	}: {
		orgId: OrgId;
		userId: UserId;
		id: SessionId;
	}): Promise<AgentSession | null> {
		const row = await db
			.selectFrom("agentSessions")
			.selectAll()
			.where("id", "=", SessionIdSchema.parse(id))
			.where("orgId", "=", orgId)
			.where("userId", "=", userId)
			.executeTakeFirst();
		if (row === undefined) return null;
		return AgentSessionSchema.parse(row);
	}

	/**
	 * A page of the recruiter's sessions, the one with the latest event first (ties by id), up to
	 * `limit`: the first with `after` null, then each after the cursor the one before it gave
	 * (schemas/page.ts). The cursor is the last session's (updatedAt, id), so the next page starts
	 * at the sessions strictly after it in that order:
	 *   last of the page at (900, "b") → next: updatedAt < 900, or updatedAt = 900 and id > "b"
	 * A session that moves while the recruiter scrolls rises to the top, out of the pages still to
	 * come, rather than showing twice.
	 */
	async sessions({
		orgId,
		userId,
		limit,
		after,
	}: {
		orgId: OrgId;
		userId: UserId;
		limit: number;
		after: string | null;
	}): Promise<Page<AgentSession>> {
		const from =
			after === null ? null : decodeCursor(SessionCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("agentSessions")
			.selectAll()
			.where("orgId", "=", orgId)
			.where("userId", "=", userId)
			.$call((query) => {
				if (from === null) return query;
				return query.where((eb) =>
					eb.or([
						eb("updatedAt", "<", from.updatedAt),
						eb.and([eb("updatedAt", "=", from.updatedAt), eb("id", ">", from.id)]),
					]),
				);
			})
			.orderBy("updatedAt", "desc")
			.orderBy("id")
			.limit(limit + 1)
			.execute();
		return cutPage({
			rows: z.array(AgentSessionSchema).parse(rows),
			limit,
			readKeys: ({ updatedAt, id }) => ({ updatedAt, id }),
		});
	}

	/**
	 * The recruiter's latest session to carry on with, the one with the latest event first, as
	 * sessions() lists them, but not one whose last event is an error: a turn that failed, which
	 * the agent's panel would otherwise open on after every reload. A session with no events yet
	 * counts. Null when they have none to carry on with.
	 *   [failed at 9, fine at 8] → the one at 8;  [failed only] → null
	 */
	async resumable({
		orgId,
		userId,
	}: {
		orgId: OrgId;
		userId: UserId;
	}): Promise<AgentSession | null> {
		const row = await db
			.selectFrom("agentSessions as session")
			.selectAll("session")
			.where("session.orgId", "=", orgId)
			.where("session.userId", "=", userId)
			.where(({ not, exists, selectFrom }) =>
				not(
					exists(
						selectFrom("agentEvents as last")
							.select("last.id")
							.whereRef("last.sessionId", "=", "session.id")
							.where("last.kind", "=", "error")
							.where(({ eb, selectFrom: inner }) =>
								eb(
									"last.seq",
									"=",
									inner("agentEvents as each")
										.select(({ fn }) => fn.max("each.seq").as("seq"))
										.whereRef("each.sessionId", "=", "session.id"),
								),
							),
					),
				),
			)
			.orderBy("session.updatedAt", "desc")
			.orderBy("session.id")
			.limit(1)
			.executeTakeFirst();
		if (row === undefined) return null;
		return AgentSessionSchema.parse(row);
	}

	/** Names the session, as the history lists it. */
	async name(id: SessionId, title: string): Promise<void> {
		await db
			.updateTable("agentSessions")
			.set({ title: z.string().trim().min(1).parse(title) })
			.where("id", "=", SessionIdSchema.parse(id))
			.execute();
	}

	/**
	 * Adds events to their session, in one batch, and moves its latest event on. An event added
	 * already (by its id) is left as it was, so a retried write adds nothing twice; a different
	 * event at a place taken fails, keeping none of them. However many there are, each insert binds
	 * what D1 allows (chunked): a turn's 30 events → inserts of as many as fit, in the same batch.
	 */
	async append(events: readonly AgentEvent[]): Promise<void> {
		const rows = events.map((event) => EventRowSchema.encode(AgentEventSchema.parse(event)));
		const last = rows.at(-1);
		if (last === undefined) return;
		const sessions = new Set(rows.map((row) => row.sessionId));
		if (sessions.size > 1) throw new Error("The events are not all of one session");
		await batch([
			...chunked(rows, (chunk) =>
				db
					.insertInto("agentEvents")
					.values(chunk)
					.onConflict((conflict) => conflict.column("id").doNothing()),
			),
			db
				.updateTable("agentSessions")
				.set({ updatedAt: sql<number>`max(updated_at, ${last.createdAt})` })
				.where("id", "=", last.sessionId),
		]);
	}

	/** The session's events after the one at `after` (0 for all of them), in order. */
	async events({
		sessionId,
		after,
	}: {
		sessionId: SessionId;
		after: number;
	}): Promise<AgentEvent[]> {
		const rows = await db
			.selectFrom("agentEvents")
			.selectAll()
			.where("sessionId", "=", SessionIdSchema.parse(sessionId))
			.where("seq", ">", z.number().int().nonnegative().parse(after))
			.orderBy("seq")
			.execute();
		return rows.map((row) => EventRowSchema.decode(row));
	}
}

/** A block's fields but its kind, as agent_events.body keeps them in JSON. */
const BodyColumn = jsonColumn(z.record(z.string(), z.json()));

/**
 * An event as its row keeps it: its block split into the kind, a column of its own, and the
 * rest, in JSON.
 *
 *   { seq: 1, block: { kind: "user-message", text: "Hi" }, … }
 *   ⇄ { seq: 1, kind: "user-message", body: '{"text":"Hi"}', … }
 */
const EventRowSchema = z.codec(
	z.strictObject({
		id: z.string(),
		sessionId: z.string(),
		seq: z.number(),
		kind: z.enum(AGENT_BLOCK_KINDS),
		body: BodyColumn,
		createdAt: z.number(),
	}),
	AgentEventSchema,
	{
		decode: ({ kind, body, ...event }) => ({ ...event, block: blockOf(kind, body) }),
		encode: ({ block, ...event }) => {
			const { kind, ...body } = block;
			return { ...event, kind, body };
		},
	},
);

/** The block a row keeps: its kind, and its body's fields. */
function blockOf(kind: AgentBlockKind, body: Record<string, unknown>): AgentBlock {
	return AgentBlockSchema.parse({ ...body, kind });
}
