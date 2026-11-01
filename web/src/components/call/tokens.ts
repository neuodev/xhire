import { TokenSource } from "livekit-client";

import type { Connection } from "@/server/livekit";

/**
 * The call's token source, which opens the call (`connect`, a server action) only when the user
 * joins. LiveKit's useSession also fetches a token as it mounts, as the session ends and on a
 * disconnect, ready for a next call in a new room, without handling a failure. Ours has one room
 * per interview and a `connect` with effects: it marks the interview started, and throws once it
 * is over, so those fetches would start the interview from the lobby and fail after its end.
 * They wait for an answer that never comes instead, which nothing awaits:
 *
 *   page opens                → no connect
 *   armed, then session.start → connect, once
 *   session ends              → no connect
 */

/** The answer to a fetch that is no join: it never comes. */
const NEVER = new Promise<Connection>(() => {});

/** A call's token source, and the switches that let its next fetch open the call. */
export type JoinTokens = {
	source: ReturnType<typeof TokenSource.literal>;
	/** Lets the next fetch open the call: called just before the session starts. */
	arm(): void;
	/** Takes that back: a join that failed before it fetched must not open the call as it ends. */
	disarm(): void;
};

/** The token source for a call that `connect` opens. */
export function joinTokens(connect: () => Promise<Connection>): JoinTokens {
	let armed = false;
	return {
		source: TokenSource.literal(() => {
			if (!armed) return NEVER;
			armed = false;
			return connect();
		}),
		arm() {
			armed = true;
		},
		disarm() {
			armed = false;
		},
	};
}
