/**
 * Which calls this voice agent takes. In production each runs in a voice agent container the
 * containers Worker seats calls on (containers/src/voice/pool.ts), CALLS_PER_CONTAINER at most, and
 * names in each call's dispatch (AgentMetadata.container); the container tells the agent its own
 * name in VOICE_AGENT_CONTAINER. LiveKit offers a call to every agent with room to spare, so each
 * takes only its own and turns the others down, and LiveKit offers them on until the right one
 * takes it.
 *
 * In development the agent runs on this machine, with no VOICE_AGENT_CONTAINER, and no container is
 * woken for a call (its container is null): it takes every call.
 *
 *   VOICE_AGENT_CONTAINER   call's container   takes it
 *   voice-agent-0           voice-agent-0      yes
 *   voice-agent-0           voice-agent-1      no
 *   unset                   anything           yes
 *   voice-agent-0           null               yes
 */
import type { AgentServer, JobRequest } from "@livekit/agents";
import {
	AgentMetadataSchema,
	CALLS_PER_CONTAINER,
	safe,
	type VoiceAgentContainerId,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";

/**
 * Whether a call seated on `seat` is this agent's, whose container is `container`:
 *   voice-agent-0, voice-agent-0 → true
 *   voice-agent-0, voice-agent-1 → false
 *   undefined, voice-agent-1     → true, on this machine
 *   voice-agent-0, null          → true, a call no container was woken for
 */
export function isOurCall({
	container,
	seat,
}: {
	/** This agent's container, VOICE_AGENT_CONTAINER; unset on this machine. */
	container: VoiceAgentContainerId | undefined;
	/** The container the call is seated on, from its dispatch. */
	seat: VoiceAgentContainerId | null;
}): boolean {
	if (container === undefined || seat === null) return true;
	return container === seat;
}

/** This agent's container, from VOICE_AGENT_CONTAINER, which its container sets; unset here. */
function readContainer(): VoiceAgentContainerId | undefined {
	return VoiceAgentContainerIdSchema.optional().parse(process.env.VOICE_AGENT_CONTAINER);
}

/**
 * LiveKit's offer of a call, taken when it is this agent's and turned down otherwise. A dispatch
 * whose metadata does not parse is taken, so the job itself fails on it and logs why, rather than
 * every agent turning it down in silence.
 */
export async function answerCall(request: JobRequest): Promise<void> {
	const metadata = safe(() => AgentMetadataSchema.parse(JSON.parse(request.job.metadata)));
	const seat = metadata.succeeded() ? metadata.unwrap().container : null;
	const ours = isOurCall({ container: readContainer(), seat });
	if (ours) return request.accept();
	return request.reject();
}

/**
 * How full this agent is, as LiveKit reads it, 0 to 1, by its calls rather than its CPU: LiveKit's
 * default, CPU, would turn a container's own seated call away while its other calls keep the CPU
 * busy. At CALLS_PER_CONTAINER calls it is full (readLoad's threshold, 1):
 *   0 calls → 0;  2 calls → 2 / 3 ≈ 0.67;  3 calls → 1, full
 */
export async function readLoad(server: AgentServer): Promise<number> {
	return server.activeJobs.length / CALLS_PER_CONTAINER;
}

/** The load at which an agent takes no more calls: CALLS_PER_CONTAINER of them. */
export const FULL_LOAD = 1;
