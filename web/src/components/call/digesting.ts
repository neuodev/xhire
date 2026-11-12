/** Whether the agent is working on something the candidate cannot hear yet (useDigesting). */

import { useEffect, useState } from "react";

import type { AgentState } from "@/components/call/live";

/**
 * How long after the candidate goes quiet the agent can still be deciding their turn has ended,
 * in ms: LiveKit's default for the longest wait (`maxDelay`), which our sessions keep. Past it the
 * agent has chosen not to answer, so nothing is on its way.
 */
const MAX_TURN_WAIT_MS = 3_000;

/**
 * Whether the agent is working on something the candidate cannot hear yet. It says `thinking`
 * through its model and its tools, up to its first sound. Before that it still says `listening`
 * while it works out whether the candidate has finished, so that stretch is read from the
 * candidate's own voice, only once they have said something:
 *   thinking                                → true
 *   listening, candidate talking            → false
 *   listening, candidate just went quiet    → true, for up to 3 s
 *   listening, candidate has not said a word → false: it is their turn to answer
 *   speaking                                → false
 *
 * `state` is the agent's, and `speaking` whether LiveKit hears the candidate.
 */
export function useDigesting(state: AgentState, speaking: boolean): boolean {
	const [heard, setHeard] = useState(false);
	const listening = state === "listening";

	/**
	 * Remembers that the candidate spoke while the agent listened, until the agent moves on or
	 * the longest wait for the end of a turn has passed since they went quiet.
	 */
	useEffect(() => {
		if (!listening) {
			setHeard(false);
			return;
		}
		if (speaking) {
			setHeard(true);
			return;
		}
		if (!heard) return;
		const timer = setTimeout(() => setHeard(false), MAX_TURN_WAIT_MS);
		return () => clearTimeout(timer);
	}, [listening, speaking, heard]);

	if (state === "thinking") return true;
	return listening && heard && !speaking;
}
