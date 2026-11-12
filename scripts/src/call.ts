/**
 * Prints a link to a test voice call with our agent on LiveKit's test page, using the local
 * LiveKit server from agents/.env. The call is about a made-up application, so its recordings
 * land under recordings/<a new uuid>/ in web's local xhire bucket, through r2dev.
 *
 * Usage: pnpm scripts call -- [task] [locale]
 *   task    a voice task in @xhire/common. Default: screening-interview
 *   locale  ar or en. Default: ar
 */

import { AGENT_NAME, AgentMetadataSchema, hosts } from "@xhire/common";
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { z } from "zod";

/** LiveKit's page that joins any server with a token. */
const TEST_PAGE = "https://meet.livekit.io/custom";

process.loadEnvFile(new URL("../../agents/.env", import.meta.url));

/** The environment's LiveKit server (@xhire/common, hosts), and the agent's key pair to sign with. */
const livekit = {
	url: hosts().livekit,
	...z
		.strictObject({ apiKey: z.string().min(1), apiSecret: z.string().min(1) })
		.parse({ apiKey: process.env.LIVEKIT_API_KEY, apiSecret: process.env.LIVEKIT_API_SECRET }),
};

const [task = "screening-interview", locale = "ar"] = process.argv.slice(2);
const metadata = AgentMetadataSchema.parse({ task, applicationId: crypto.randomUUID(), locale });

const token = new AccessToken(livekit.apiKey, livekit.apiSecret, { identity: "tester", ttl: "1h" });
// A new room each run, so LiveKit applies the agent's dispatch.
token.addGrant({ room: `test-${crypto.randomUUID()}`, roomJoin: true });
token.roomConfig = new RoomConfiguration({
	agents: [new RoomAgentDispatch({ agentName: AGENT_NAME, metadata: JSON.stringify(metadata) })],
});

const link = new URL(TEST_PAGE);
link.searchParams.set("liveKitUrl", livekit.url);
link.searchParams.set("token", await token.toJwt());
console.log(link.href);
