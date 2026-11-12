/**
 * What web asks to give a call its voice agent, over a service binding to this Worker's
 * VoiceAgentSeats entrypoint (web's wrangler.jsonc, VOICE_AGENTS): a named entrypoint, which no
 * request to this Worker's public route reaches, so it needs no token of its own. It answers fetch
 * rather than RPC, as web's binding to another Worker is typed as a plain Service, which an RPC
 * method could only be called on through a cast; the body on both sides is @xhire/common's.
 *
 *   POST /voice-agents/assign { "room": "7c1e…" } → 200 { "container": "voice-agent-0" }, once registered
 *   POST /voice-agents/assign { "room": "x" }     → 400, the body's problems
 *   GET /voice-agents/assign, POST /anything      → 404
 */
import { WorkerEntrypoint } from "cloudflare:workers";
import { safe, VOICE_AGENT_ASSIGN_PATH, VoiceAgentRequestSchema } from "@xhire/common";

import type { Env } from "@/types";

/** The one pool every call's voice agent is assigned from (voice/pool.ts). */
const POOL = "pool";

/**
 * Whether the request asks for a call's voice agent: POST to VOICE_AGENT_ASSIGN_PATH, on any host.
 *   POST https://containers.xhire.net/voice-agents/assign → true;  GET … or POST …/other → false
 */
function isAssignRequest(request: Request): boolean {
	return request.method === "POST" && new URL(request.url).pathname === VOICE_AGENT_ASSIGN_PATH;
}

export class VoiceAgentSeats extends WorkerEntrypoint<Env> {
	/**
	 * Assigns the call held in the body's room a voice agent container and wakes it
	 * (VoiceAgentPool.assignVoiceAgent), answering with the container once its agent is registered
	 * with LiveKit. Any other method or path is 404, and a body that does not parse 400; every
	 * container full, or one that did not register, throws, which the runtime answers with 500.
	 */
	override async fetch(request: Request): Promise<Response> {
		if (!isAssignRequest(request)) return new Response("not found", { status: 404 });
		const body = await safe(request.json());
		const parsed = VoiceAgentRequestSchema.safeParse(body.succeeded() ? body.unwrap() : null);
		if (!parsed.success) return new Response(parsed.error.message, { status: 400 });
		const pool = this.env.VOICE_AGENT_POOL.getByName(POOL);
		const container = await pool.assignVoiceAgent(parsed.data.room);
		return Response.json({ container });
	}
}
