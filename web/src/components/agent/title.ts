import type { AgentSession } from "@xhire/db/schemas";

/**
 * A session's title, as the history and its page show it: the agent's name for it (its first
 * message), or what a session not named yet is called. Plain, so server pages call it too.
 */
export function titleOf(session: AgentSession, untitled: string): string {
	if (session.title === null) return untitled;
	return session.title;
}
