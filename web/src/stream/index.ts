import { type SessionId, SessionIdSchema, safePromise } from "@xhire/common";
import { AgentStreamBatchSchema, verifyTicket } from "@xhire/workflows";
import { z } from "zod";

import type { Session } from "@/stream/session";

/**
 * The agent's live stream (@xhire/workflows, stream.ts), served by web's Worker ahead of Next
 * (worker.ts; locally the explorer, scripts/explorer.ts), one Session object per session, at the
 * session's path (agentStreamPath):
 *
 * - POST, from the engine, with the stream's secret as its bearer token: publishes a batch of
 *   messages. 204 once every page watching has it; 403 for a wrong secret, 400 for a bad body.
 * - GET with a WebSocket upgrade, from a page, with a ticket web signed (?ticket=…): watches the
 *   session. 101 into the WebSocket; 403 for a ticket that is not this session's, or expired.
 *
 * Null for any other path, which is Next's.
 */
export function stream(request: Request, env: CloudflareEnv): Promise<Response> | null {
	const id = STREAM_PATH.exec(new URL(request.url).pathname)?.at(1);
	if (id === undefined) return null;
	return route({ request, env, id });
}

/** A session's stream: /streams/0b6f2c9e-…. */
const STREAM_PATH = /^\/streams\/([^/]+)$/u;

/** A request to a session's stream, its id as the path has it. */
type Routed = { request: Request; env: CloudflareEnv; id: string };

async function route({ request, env, id }: Routed): Promise<Response> {
	const sessionId = SessionIdSchema.safeParse(id);
	if (!sessionId.success) return new Response("not found", { status: 404 });
	const session = env.SESSIONS.getByName(sessionId.data);
	if (request.method === "POST") return publish({ request, session });
	if (request.headers.get("Upgrade") === "websocket")
		return watch({ request, sessionId: sessionId.data, session });
	return new Response("method not allowed", { status: 405 });
}

/** Where a request goes: its session's object. */
type Reached = { request: Request; session: DurableObjectStub<Session> };

/**
 * The secret web shares with the engine (STREAM_SECRET): the engine's bearer token to publish,
 * and the key web signs tickets with. In web's .env.development.local locally, which the explorer
 * reads too; a Worker secret in production.
 */
function streamSecret(): string {
	return z.string().min(1).parse(process.env.STREAM_SECRET);
}

/** Hands the engine's batch to the session's pages. */
async function publish({ request, session }: Reached): Promise<Response> {
	if (!authorized(request, streamSecret())) return new Response("forbidden", { status: 403 });
	const body = await safePromise(request.json());
	const batch = AgentStreamBatchSchema.safeParse(body.succeeded() ? body.unwrap() : null);
	if (!batch.success) return new Response(z.prettifyError(batch.error), { status: 400 });
	await session.publish(batch.data);
	return new Response(null, { status: 204 });
}

/** Lets a page with a ticket for the session in. */
async function watch({
	request,
	sessionId,
	session,
}: Reached & { sessionId: SessionId }): Promise<Response> {
	const ticket = new URL(request.url).searchParams.get("ticket");
	if (ticket === null) return new Response("forbidden", { status: 403 });
	const valid = await verifyTicket({ ticket, sessionId, secret: streamSecret(), now: Date.now() });
	if (!valid) return new Response("forbidden", { status: 403 });
	return session.fetch(request);
}

/**
 * Whether the request carries `Bearer <secret>`. Compared in constant time, every character
 * whatever the first that differs, so a wrong secret cannot be recovered character by character.
 */
function authorized(request: Request, secret: string): boolean {
	const given = request.headers.get("Authorization");
	const expected = `Bearer ${secret}`;
	if (given === null || given.length !== expected.length) return false;
	const differences = Array.from(
		{ length: given.length },
		(_, at) => given.charCodeAt(at) ^ expected.charCodeAt(at),
	);
	return differences.reduce((all, difference) => all | difference, 0) === 0;
}
