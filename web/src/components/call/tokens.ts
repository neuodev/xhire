import { TokenSource } from "livekit-client";

import type { Connection } from "@/server/livekit";

/**
 * The call's token source, which hands LiveKit the connection the join opened (call.tsx: `connect`,
 * a server action, which holds the interview and assigns the call its voice agent) and nothing
 * else. LiveKit's useSession also fetches a token as it mounts, as the session ends and on a
 * disconnect, ready for a next call in a new room, without handling a failure. Ours has one room
 * per interview, opened once per join, so those fetches wait for an answer that never comes, which
 * nothing awaits:
 *
 *   page opens                     → nothing handed
 *   armed with a connection, start → that connection, once
 *   session ends                   → nothing handed
 */

/** The answer to a fetch that is no join: it never comes. */
const NEVER = new Promise<Connection>(() => {});

/** A call's token source, and the switches that hand it the join's connection. */
export type JoinTokens = {
	source: ReturnType<typeof TokenSource.literal>;
	/** Hands the next fetch `connection`: called with the join's, just before the session starts. */
	arm(connection: Connection): void;
	/** Takes it back: a join that failed before it fetched must not hand it out as it ends. */
	disarm(): void;
};

/** The token source for a call, handing out each join's connection once. */
export function joinTokens(): JoinTokens {
	let armed: Connection | null = null;
	return {
		source: TokenSource.literal(() => {
			const connection = armed;
			armed = null;
			if (connection === null) return NEVER;
			return Promise.resolve(connection);
		}),
		arm(connection) {
			armed = connection;
		},
		disarm() {
			armed = null;
		},
	};
}
