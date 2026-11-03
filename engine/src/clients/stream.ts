import { once, type SessionId, safePromise } from "@xhire/common";
import type { AgentStreamMessage } from "@xhire/workflows";
import { AgentStream } from "@xhire/workflows/client";

import { config } from "@/config";

/** Web's stream of the agent's sessions, reached once config is read. */
const stream = once(() => new AgentStream(config.stream()));

/**
 * Publishes to the session's live stream (@xhire/workflows, stream.ts), as best it can. The
 * stream only shows the pages early what D1 keeps anyway, so a publish that fails is logged and
 * dropped: failing the activity for it would ask Claude again, or save again, for nothing.
 */
export async function publish(sessionId: SessionId, messages: AgentStreamMessage[]): Promise<void> {
	const published = await safePromise(stream().publish(sessionId, messages));
	if (published.errored())
		console.warn(
			JSON.stringify({
				msg: "agent stream publish failed",
				sessionId,
				error: published.error().message,
			}),
		);
}
