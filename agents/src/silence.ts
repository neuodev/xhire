/**
 * A call whose agent goes silent ends, as a failure, rather than going on with the candidate reading
 * the agent's words in the captions and hearing none of them.
 *
 * LiveKit raises no error for it. A text-to-speech model slow to send its first audio (Gemini 3.8
 * Flash TTS took up to 12 s a sentence) runs into the session's ttsReadIdleTimeout, 10 s: LiveKit
 * closes the stream, logs only "TTS stream stalled after producing audio, forcing close", and marks
 * the reply played ("playout completed without interruption"), with its text in the transcript.
 * What gives it away is the reply's metrics: LiveKit stamps startedSpeakingAt on the first frame the
 * candidate is played, so a reply played to its end without it was never heard at all.
 */
import { type llm, log, voice } from "@livekit/agents";

/**
 * Whether an item the session added is a reply the candidate never heard: the agent's message, not
 * cut short, that never started speaking.
 *
 *   assistant, not interrupted, metrics {}                          → true
 *   assistant, not interrupted, metrics { startedSpeakingAt: 1.7e9 } → false: it was heard
 *   assistant, interrupted, metrics {}                              → false: the candidate spoke first
 *   user                                                            → false
 *   a tool call                                                     → false
 */
export function isUnheardReply(item: llm.ChatItem): boolean {
	if (item.type !== "message") return false;
	if (item.role !== "assistant") return false;
	if (item.interrupted) return false;
	return item.metrics.startedSpeakingAt === undefined;
}

/**
 * Ends the call at the first reply the candidate never heard (isUnheardReply), at once and as an
 * error: the session closes with reason "error", which D1 keeps (interview/session.ts) and on which
 * the job shuts down, so the agent leaves and the candidate's page shows the call failed.
 */
export function endSilentCall(session: voice.AgentSession): void {
	session.on(voice.AgentSessionEventTypes.ConversationItemAdded, ({ item }) => {
		if (!isUnheardReply(item)) return;
		log().error({ itemId: item.id }, "the candidate heard none of a reply; ending the call");
		session.shutdown({ drain: false, reason: voice.CloseReason.ERROR });
	});
}
