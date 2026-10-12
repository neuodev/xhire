/**
 * Xhire's agent: one LiveKit worker for every task. Web dispatches it into a room by name
 * with metadata saying what to do (the task), the context (e.g. a job), and how to reach our
 * backend (web's MCP server, with a token for that task only).
 *
 *   pnpm agents dev     connects to LiveKit (LIVEKIT_URL) and waits for dispatches
 */
import { fileURLToPath } from "node:url";
import {
	Agent,
	AgentSession,
	AgentSessionEventTypes,
	cli,
	defineAgent,
	type JobContext,
	ServerOptions,
} from "@livekit/agents";
import * as anthropic from "@livekit/agents-plugin-anthropic";
import { type Room, RoomEvent } from "@livekit/rtc-node";
import { AGENT_NAME, AgentMetadataSchema, CHANGED_TOPIC, REFRESH_TOPIC } from "@xhire/common";

import { config } from "@/config";
import { connectMcp } from "@/mcp";
import { TASKS } from "@/tasks";

const MODEL = "claude-sonnet-5-5";

/**
 * The agent works by text alone: the LLM, with no speech-to-text or text-to-speech. Claude
 * Sonnet 5.5, on Anthropic's own API, so tool use and streaming work as Anthropic built them.
 */
function createSession(): AgentSession {
	const llm = new anthropic.LLM({ model: MODEL, apiKey: config.anthropicApiKey });
	return new AgentSession({ llm });
}

/** Tells the recruiter's page that something it shows changed, so it reloads it. */
async function publishRefresh(room: Room): Promise<void> {
	await room.localParticipant?.publishData(new TextEncoder().encode("refresh"), {
		reliable: true,
		topic: REFRESH_TOPIC,
	});
}

export default defineAgent({
	entry: async (ctx: JobContext) => {
		const metadata = AgentMetadataSchema.parse(JSON.parse(ctx.job.metadata));
		await ctx.connect();

		const mcp = await connectMcp(metadata.mcp, () => publishRefresh(ctx.room));
		ctx.addShutdownCallback(() => mcp.close());
		const { instructions, opening } = await TASKS[metadata.task].prepare(mcp, metadata);

		// Replies are sent as text transcripts, so the recruiter's page shows the conversation.
		const session = createSession();
		// The session closes itself after repeated model errors (e.g. Anthropic refuses the key),
		// but agents-js keeps the job in the room, deaf to the chat. End the job with it, so the
		// agent leaves the room and the recruiter's page shows that it failed.
		session.on(AgentSessionEventTypes.Close, ({ reason }) => ctx.shutdown(reason));
		await session.start({
			agent: new Agent({ instructions, tools: mcp.tools }),
			room: ctx.room,
			inputOptions: { audioEnabled: false },
			outputOptions: { audioEnabled: false },
		});

		session.generateReply({ instructions: opening });

		// The recruiter saved changes themselves (e.g. in the job form): re-read them, so the
		// conversation continues from what is actually saved.
		ctx.room.on(RoomEvent.DataReceived, (_payload, _from, _kind, topic) => {
			if (topic !== CHANGED_TOPIC) return;
			session.generateReply({
				instructions:
					"The recruiter just saved changes themselves. Re-read the data with your tools, then continue from it in one short sentence, without repeating what they changed.",
			});
		});
	},
});

cli.runApp(
	new ServerOptions({
		agent: fileURLToPath(import.meta.url),
		agentName: AGENT_NAME,
		wsURL: config.livekitUrl,
		apiKey: config.livekitApiKey,
		apiSecret: config.livekitApiSecret,
	}),
);
