import "server-only";

import {
	AGENT_NAME,
	type AgentMetadata,
	AgentMetadataSchema,
	type OrgId,
	route,
	type UserId,
} from "@xhire/common";
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { z } from "zod";

import type { Locale } from "@/i18n/config";
import { signAgentToken } from "@/mcp/token";

/**
 * Read when a connection is requested rather than when this module loads, so a missing
 * setting breaks only the agent chat, not every page importing the job actions.
 */
const ConfigSchema = z.strictObject({
	url: z.url({ protocol: /^wss?$/ }),
	apiKey: z.string().min(1),
	apiSecret: z.string().min(1),
	/**
	 * Where the agent reaches this app's MCP server: http://localhost:3000 locally (the agent
	 * runs on the same machine), the public origin in production.
	 */
	appUrl: z.url({ protocol: /^https?$/ }),
});

export type Connection = { serverUrl: string; participantToken: string };

/**
 * A token for a recruiter to join a room about one job draft. The token carries the agent's
 * dispatch, so the agent joins when the recruiter does, with metadata telling it the task, the
 * job, the recruiter's language, and how to reach our backend: /mcp, with a token for this
 * task on this job only.
 */
export async function jobRoomConnection(
	orgId: OrgId,
	userId: UserId,
	jobId: string,
	locale: Locale,
): Promise<Connection> {
	const config = ConfigSchema.parse({
		url: process.env.LIVEKIT_URL,
		apiKey: process.env.LIVEKIT_API_KEY,
		apiSecret: process.env.LIVEKIT_API_SECRET,
		appUrl: process.env.APP_URL,
	});

	const metadata: AgentMetadata = AgentMetadataSchema.parse({
		task: "job-drafting",
		jobId,
		locale,
		mcp: {
			url: route("mcp", {}, { origin: config.appUrl }),
			token: await signAgentToken({ task: "job-drafting", orgId, jobId }),
		},
	});

	const token = new AccessToken(config.apiKey, config.apiSecret, { identity: userId, ttl: "1h" });
	// A new room for every connection. LiveKit applies the token's dispatch only when it creates
	// the room, so rejoining a room still open (a reload, or the agent restarting while the page
	// stays in it) would bring no agent. Nothing lives in the room beyond the conversation: the
	// agent reads the draft afresh, and an abandoned room closes once it is empty.
	const room = `job-${jobId}-${crypto.randomUUID()}`;
	token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true });
	token.roomConfig = new RoomConfiguration({
		agents: [new RoomAgentDispatch({ agentName: AGENT_NAME, metadata: JSON.stringify(metadata) })],
	});

	return { serverUrl: config.url, participantToken: await token.toJwt() };
}
