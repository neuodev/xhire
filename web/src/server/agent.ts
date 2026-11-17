"use server";

import {
	hosts,
	type JobId,
	type OrgId,
	type SessionId,
	SessionIdSchema,
	storage,
} from "@xhire/common";
import {
	type AgentEvent,
	type AgentSession,
	CursorSchema,
	models,
	type Page,
} from "@xhire/db/worker";
import { type AgentArgs, AgentMessageSchema } from "@xhire/workflows";
import { AgentStream } from "@xhire/workflows/client";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { requireDevTools } from "@/auth/preview";
import { type Recruiter, requireRecruiter } from "@/auth/recruiter";
import { toLocale } from "@/i18n/config";
import { bucket, listAll } from "@/server/bucket";
import { workflows } from "@/server/workflows";

/**
 * The agent's server actions: a recruiter's sessions with our agent, each run by its workflow in
 * the engine (@xhire/workflows, agent.ts), its events kept in D1, its turn being written on the
 * live stream (stream.ts). Every export of a "use server" file is a public endpoint the browser
 * can call, so each re-checks the recruiter and finds the session among their own.
 */

/** What the recruiter writes to a session: its id, and the message with the page it is from. */
const MessageSchema = z.strictObject({
	sessionId: SessionIdSchema,
	message: AgentMessageSchema,
});

/**
 * Whether a message may be sent from this page's job.
 *   a page with no job (null)            → true
 *   a job of the organization            → true
 *   another organization's, or no such   → false
 */
async function isPageJobAllowed(orgId: OrgId, jobId: JobId | null): Promise<boolean> {
	if (jobId === null) return true;
	const job = await models.jobs.readOrgJob(orgId, jobId);
	return job !== null;
}

/**
 * Hands the recruiter's message to the session, starting it when it is new: the page makes a new
 * session's id, so the first message opens it. Safe to send again (a retried request): the
 * session takes a message once, by its id. A page's job that is not their organization's is not
 * found.
 */
export async function sendToAgent(input: z.input<typeof MessageSchema>): Promise<void> {
	const recruiter = await requireRecruiter();
	const { sessionId, message } = MessageSchema.parse(input);
	const allowed = await isPageJobAllowed(recruiter.orgId, message.page.jobId);
	if (!allowed) notFound();
	await models.agents.open({ id: sessionId, ...recruiter, createdAt: Date.now() });
	await findSession(recruiter, sessionId);
	await workflows().agent.send(await argsOf(recruiter, sessionId), { kind: "message", ...message });
}

/** The recruiter's answer to a call that waits for it (publishing a job, closing it, a budget). */
const DecisionSchema = z.strictObject({
	sessionId: SessionIdSchema,
	callId: z.string().min(1),
	approved: z.boolean(),
});

/** Hands the session the recruiter's decision on a call that waits for it. */
export async function decideForAgent(input: z.input<typeof DecisionSchema>): Promise<void> {
	const recruiter = await requireRecruiter();
	const { sessionId, callId, approved } = DecisionSchema.parse(input);
	await findSession(recruiter, sessionId);
	await workflows().agent.send(await argsOf(recruiter, sessionId), {
		kind: "decision",
		callId,
		approved,
	});
}

/** How many sessions a page of the history holds: about a screen of the menu's rows and more. */
const HISTORY_PAGE = 20;

/**
 * A page of the recruiter's sessions, the one with the latest event first: the first with
 * `after` null, then each after the cursor the page before gave (Page, scrolled on with
 * usePages).
 */
export async function agentSessions(after: string | null): Promise<Page<AgentSession>> {
	const recruiter = await requireRecruiter();
	const cursor = CursorSchema.nullable().parse(after);
	return models.agents.sessions({ ...recruiter, limit: HISTORY_PAGE, after: cursor });
}

/**
 * The recruiter's latest session and what D1 keeps of it, for the agent's panel beside their
 * pages to carry on with: the one with the latest event, but not one whose last turn failed
 * (models.agents.resumable), which would open on its error after every reload. Null before their
 * first, or while every session they have ended failing, and the panel starts a new one.
 */
export async function latestAgentSession(): Promise<{ id: SessionId; read: AgentRead } | null> {
	const recruiter = await requireRecruiter();
	const latest = await models.agents.resumable(recruiter);
	if (latest === null) return null;
	return { id: latest.id, read: await readAgent(latest.id, 0) };
}

/**
 * What the page reads of a session: its events after the one at `after` (0 for all of them), in
 * order. Read when the page opens, and each time the stream says more were saved.
 */
export type AgentRead = { events: AgentEvent[] };

export async function readAgent(sessionId: string, after: number): Promise<AgentRead> {
	const recruiter = await requireRecruiter();
	const id = SessionIdSchema.parse(sessionId);
	await findSession(recruiter, id);
	const from = z.int().nonnegative().parse(after);
	return { events: await models.agents.events({ sessionId: id, after: from }) };
}

/**
 * Where the page watches the session's live stream: a WebSocket address with a ticket good for a
 * minute, so the page asks for a new one each time it connects.
 */
export async function watchAgent(sessionId: string): Promise<string> {
	const recruiter = await requireRecruiter();
	const id = SessionIdSchema.parse(sessionId);
	await findSession(recruiter, id);
	return agentStream().watchUrl(id, Date.now());
}

/**
 * Development only: a session as our agent holds it, for the session inspector
 * (components/dev/session.tsx): its events as D1 keeps them, every block in order, and the
 * whole request its latest turn sent the model (engine/src/agent: system, tools and every
 * message, as the engine kept it in the bucket before sending it), null before its first turn.
 */
export type AgentInspection = {
	events: AgentEvent[];
	request: { key: string; value: unknown } | null;
};

/**
 * The turn a request's key is of: turn-12.json → 12; null for a key of another file.
 *   agent/0b6f…/prompts/turn-12.json → 12
 */
function turnOf(key: string): number | null {
	const turn = key.match(/\/turn-(\d+)\.json$/)?.at(1);
	if (turn === undefined) return null;
	return Number(turn);
}

/** Reads the session as AgentInspection says; throws outside the development tools' reach (auth/preview.ts). */
export async function inspectAgent(sessionId: string): Promise<AgentInspection> {
	await requireDevTools();
	const recruiter = await requireRecruiter();
	const id = SessionIdSchema.parse(sessionId);
	await findSession(recruiter, id);
	const [events, files] = await Promise.all([
		models.agents.events({ sessionId: id, after: 0 }),
		listAll(storage.agent.prompts.folder(id)),
	]);

	/** The latest turn's request: the file whose turn is the highest. */
	const latest = files
		.flatMap(({ key }) => {
			const turn = turnOf(key);
			if (turn === null) return [];
			return [{ key, turn }];
		})
		.reduce<{ key: string; turn: number } | null>(
			(found, file) => (found === null || file.turn > found.turn ? file : found),
			null,
		);
	if (latest === null) return { events, request: null };
	const file = await bucket().get(latest.key);
	if (file === null) return { events, request: null };
	return { events, request: { key: latest.key, value: JSON.parse(await file.text()) } };
}

/** The recruiter's session by its id; not found when it is not theirs, or there is none. */
async function findSession(recruiter: Recruiter, id: SessionId) {
	const session = await models.agents.session({ ...recruiter, id });
	if (session === null) notFound();
	return session;
}

/** What the session's workflow runs with: the recruiter, in the language they use the app in. */
async function argsOf(recruiter: Recruiter, sessionId: SessionId): Promise<AgentArgs> {
	return { sessionId, ...recruiter, locale: toLocale(await getLocale()) };
}

/**
 * The live stream: where web's Worker serves it, by the environment (@xhire/common, hosts.ts:
 * https://xhire.net, or http://localhost:8787 locally, the explorer), and STREAM_SECRET, shared
 * with the engine, which publishes with it, and which web signs tickets with.
 */
function agentStream(): AgentStream {
	const stream = z
		.strictObject({ secret: z.string().min(1) })
		.parse({ secret: process.env.STREAM_SECRET });
	return new AgentStream({ url: hosts().stream, secret: stream.secret });
}
