import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
	hosts,
	isDev,
	type LiveKitRoomId,
	VOICE_AGENT_ASSIGN_PATH,
	VoiceAgentAnswerSchema,
	type VoiceAgentContainerId,
} from "@xhire/common";

/**
 * Each call's voice agent, from the containers Worker (containers/src/voice/), which seats it on a
 * container with a seat left and wakes it: as the interview's page gets ready, before its lobby, its
 * screen saying the assistant is getting ready (server/calls.ts, prepareVoiceAgent), then again as
 * the candidate joins, at once while it is still up (connectScreening, connectTechnical). Under
 * `next dev` nothing is assigned: the voice agent runs on this machine (`pnpm agents dev`) and takes
 * every call, so the call's dispatch names no container.
 */

/**
 * The voice agent container the call held in `room` is seated on, once its agent is registered
 * with LiveKit; null under `next dev`. Throws when the containers Worker could not give one (every
 * container full, or one that did not register), as the call cannot start without its agent:
 *   production, room 7c1e… → POST https://containers.xhire.net/voice-agents/assign → "voice-agent-0"
 *   development            → null
 */
export async function assignVoiceAgent(room: LiveKitRoomId): Promise<VoiceAgentContainerId | null> {
	if (isDev()) return null;
	const url = new URL(VOICE_AGENT_ASSIGN_PATH, hosts().containers);
	const response = await getCloudflareContext().env.VOICE_AGENTS.fetch(url, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ room }),
	});
	if (!response.ok)
		throw new Error(`No voice agent for the call: ${response.status} ${await response.text()}`);
	return VoiceAgentAnswerSchema.parse(await response.json()).container;
}
