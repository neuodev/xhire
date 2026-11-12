/**
 * What web calls to give a call its voice agent, over a service binding to this Worker's
 * VoiceAgentSeats entrypoint (web's wrangler.jsonc): an RPC, which no request to this Worker's
 * public route can reach, so it needs no token of its own.
 *
 *   const container = await env.VOICE_AGENTS.assignVoiceAgent(room);   // "voice-agent-0", once registered
 */
import { WorkerEntrypoint } from "cloudflare:workers";
import type { LiveKitRoomId, VoiceAgentContainerId } from "@xhire/common";

import type { Env } from "@/types";

/** The one pool every call's voice agent is assigned from (voice/pool.ts). */
const POOL = "pool";

export class VoiceAgentSeats extends WorkerEntrypoint<Env> {
	/**
	 * Assigns the call held in `room` a voice agent container and wakes it
	 * (VoiceAgentPool.assignVoiceAgent), returning the container's id for the call's dispatch once its
	 * agent is registered with LiveKit.
	 */
	async assignVoiceAgent(room: LiveKitRoomId): Promise<VoiceAgentContainerId> {
		return this.env.VOICE_AGENT_POOL.getByName(POOL).assignVoiceAgent(room);
	}
}
