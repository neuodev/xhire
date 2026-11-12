/** The ids the tests seat and wake with, each parsed as the Worker parses them. */
import {
	type LiveKitRoomId,
	LiveKitRoomIdSchema,
	type VoiceAgentContainerId,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";

/** The id of the voice agent container numbered `index`: 0 → voice-agent-0. */
export function buildContainerId(index: number): VoiceAgentContainerId {
	return VoiceAgentContainerIdSchema.parse(`voice-agent-${index}`);
}

/** A new room's id, a UUID as an interview's is: "7c1e4b0a-…". */
export function newRoomId(): LiveKitRoomId {
	return LiveKitRoomIdSchema.parse(crypto.randomUUID());
}
