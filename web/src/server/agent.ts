"use server";

import {
	type AgentEvent,
	type AgentSession,
	CursorSchema,
	type JobSnapshot,
	models,
	type Page,
	toJobSnapshot,
} from "@xhire/db/worker";
import { type AgentArgs, AgentMessageSchema } from "@xhire/workflows";
import { AgentStream } from "@xhire/workflows/client";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { type Recruiter, requireRecruiter } from "@/auth/recruiter";
import { isDev } from "@/env";
import { toLocale } from "@/i18n/config";
import { bucket, listAll } from "@/server/bucket";
import { jobLink } from "@/server/links";
import { workflows } from "@/server/workflows";

/**
 * The agent's server actions: a recruiter's sessions with our agent, each run by its workflow in
 * the engine (@xhire/workflows, agent.ts), its events kept in D1, its turn being written on the
 * live stream (stream.ts). Every export of a "use server" file is a public endpoint the browser
 * can call, so each re-checks the recruiter and finds the session among their own.
 */

/** What the recruiter writes to a session: its id, and the job they are looking at, if any. */
const MessageSchema = z.strictObject({
	sessionId: z.uuid(),
	message: AgentMessageSchema,
});

/**
 * Hands the recruiter's message to the session, starting it when it is new: the page makes a new
 * session's id, so the first message opens it. Safe to send again (a retried request): the
 * session takes a message once, by its id. A job that is not their organization's is not found.
 */
export async function sendToAgent(input: z.input<typeof MessageSchema>): Promise<void> {
	const recruiter = await requireRecruiter();
	const { sessionId, message } = MessageSchema.parse(input);
	if (message.jobId !== null && (await models.jobs.get(recruiter.orgId, message.jobId)) === null)
		notFound();
	await models.agents.open({ id: sessionId, ...recruiter, createdAt: Date.now() });
	await findSession(recruiter, sessionId);
	await workflows().agent.send(await argsOf(recruiter, sessionId), { kind: "message", ...message });
}

/** The recruiter's answer to a call that waits for it (publishing a job, closing it, a budget). */
const DecisionSchema = z.strictObject({
	sessionId: z.uuid(),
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
export async function latestAgentSession(): Promise<{ id: string; read: AgentRead } | null> {
	const recruiter = await requireRecruiter();
	const latest = await models.agents.resumable(recruiter);
	if (latest === null) return null;
	return { id: latest.id, read: await readAgent(latest.id, 0) };
}

/**
 * What the page reads of a session: its events after the one at `after` (0 for all of them), in
 * order, and every job the session brought in as it is now (null once the organization has no
 * such job), for the page to mark a job card whose job has changed since. Read when the page
 * opens, and each time the stream says more were saved.
 */
export type AgentRead = { events: AgentEvent[]; jobs: Record<string, JobSnapshot | null> };

export async function readAgent(sessionId: string, after: number): Promise<AgentRead> {
	const recruiter = await requireRecruiter();
	await findSession(recruiter, z.uuid().parse(sessionId));
	const from = z.int().nonnegative().parse(after);
	const events = await models.agents.events({ sessionId, after: 0 });
	const ids = new Set(events.flatMap(({ block }) => (block.kind === "job" ? [block.job.id] : [])));
	const jobs = await Promise.all(
		[...ids].map(
			async (id): Promise<[string, JobSnapshot | null]> => [id, await currentJob(recruiter, id)],
		),
	);
	return { events: events.filter((event) => event.seq > from), jobs: Object.fromEntries(jobs) };
}

/**
 * The organization's job as it is now, as a job block keeps it (the engine's jobSnapshot, the
 * same way); null when it has none.
 */
async function currentJob({ orgId }: Recruiter, jobId: string): Promise<JobSnapshot | null> {
	const [job, budget] = await Promise.all([
		models.jobs.details(orgId, jobId),
		models.budgets.get(orgId, jobId),
	]);
	if (job === null || budget === null) return null;
	const link = job.status === "draft" ? null : jobLink(job.code);
	return toJobSnapshot({ job, caps: budget.caps, link });
}

/**
 * Where the page watches the session's live stream: a WebSocket address with a ticket good for a
 * minute, so the page asks for a new one each time it connects.
 */
export async function watchAgent(sessionId: string): Promise<string> {
	const recruiter = await requireRecruiter();
	await findSession(recruiter, z.uuid().parse(sessionId));
	return agentStream().watchUrl(sessionId, Date.now());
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
 * The turn a request's key is of: turn-12.request.json → 12; null for a key of another file.
 *   prompts/agent/0b6f…/turn-12.request.json → 12
 */
function turnOf(key: string): number | null {
	const turn = key.match(/\/turn-(\d+)\.request\.json$/)?.at(1);
	if (turn === undefined) return null;
	return Number(turn);
}

/** Reads the session as AgentInspection says; refused outside `next dev`. */
export async function inspectAgent(sessionId: string): Promise<AgentInspection> {
	if (!isDev()) throw new Error("Inspecting a session is for development only");
	const recruiter = await requireRecruiter();
	const id = z.uuid().parse(sessionId);
	await findSession(recruiter, id);
	const [events, files] = await Promise.all([
		models.agents.events({ sessionId: id, after: 0 }),
		listAll(`prompts/agent/${id}/`),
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
async function findSession(recruiter: Recruiter, id: string) {
	const session = await models.agents.session({ ...recruiter, id });
	if (session === null) notFound();
	return session;
}

/** What the session's workflow runs with: the recruiter, in the language they use the app in. */
async function argsOf(recruiter: Recruiter, sessionId: string): Promise<AgentArgs> {
	return { sessionId, ...recruiter, locale: toLocale(await getLocale()) };
}

/**
 * The live stream, from the environment:
 *
 *   STREAM_URL     where web's Worker serves it: http://localhost:8787 locally (the explorer)
 *   STREAM_SECRET  shared with the engine, which publishes with it; web signs tickets with it
 */
function agentStream(): AgentStream {
	const connection = z
		.strictObject({ url: z.url({ protocol: /^https?$/ }), secret: z.string().min(1) })
		.parse({ url: process.env.STREAM_URL, secret: process.env.STREAM_SECRET });
	return new AgentStream(connection);
}
