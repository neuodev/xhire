/**
 * Xhire's agent: one LiveKit worker for every task. Web dispatches it into a room with
 * metadata naming the task, which decides whether the agent talks by text or by voice.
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
	type VAD,
} from "@livekit/agents";
import * as anthropic from "@livekit/agents-plugin-anthropic";
import * as silero from "@livekit/agents-plugin-silero";
import { AGENT_NAME, AgentMetadataSchema, type Locale } from "@xhire/common";

import { config } from "@/config";
import { voiceModels } from "@/models";
import { prepareTask, TASKS } from "@/tasks";

/** The LLM of a text chat. */
const TEXT_MODEL = "claude-sonnet-5-5";

/** Job processes kept booted and waiting, so a call does not wait for one to start. */
const IDLE_PROCESSES = 1;

/**
 * How sure, 0 to 1, Silero must be that a sound is speech. Above its 0.5 default, so room noise
 * (a fan, a TV) does not hold the user's turn open and delay the agent's reply.
 */
const VAD_THRESHOLD = 0.65;

/** This process's VAD, once it starts loading. */
let vad: Promise<VAD> | null = null;

/** Silero's VAD, loaded once per process: in prewarm, before its first call. */
function loadVad(): Promise<VAD> {
	vad ??= silero.VAD.load({ activationThreshold: VAD_THRESHOLD });
	return vad;
}

/** A chat by text alone. */
function textSession(): AgentSession {
	const llm = new anthropic.LLM({ model: TEXT_MODEL, apiKey: config.anthropicApiKey });
	return new AgentSession({ llm });
}

/**
 * A voice call. Speech-to-text detects the end of the user's turn (LiveKit's turn detector has
 * no Arabic); Silero's VAD lets the user interrupt the agent (LiveKit's adaptive interruption
 * needs its cloud).
 */
async function voiceSession(locale: Locale): Promise<AgentSession> {
	return new AgentSession({
		...voiceModels(locale),
		vad: await loadVad(),
		turnHandling: { turnDetection: "stt", interruption: { mode: "vad" } },
	});
}

export default defineAgent({
	prewarm: () => loadVad(),
	entry: async (ctx: JobContext) => {
		const metadata = AgentMetadataSchema.parse(JSON.parse(ctx.job.metadata));
		await ctx.connect();

		const voice = TASKS[metadata.task].mode === "voice";
		const plan = await prepareTask(ctx, metadata);
		const session = voice ? await voiceSession(metadata.locale) : textSession();
		// The session closes itself after repeated model errors; end the job with it, so the agent
		// leaves the room and the user's page shows the failure.
		session.on(AgentSessionEventTypes.Close, ({ reason }) => ctx.shutdown(reason));
		await session.start({
			agent: new Agent({ instructions: plan.instructions, tools: plan.tools }),
			room: ctx.room,
			inputOptions: { audioEnabled: voice },
			outputOptions: { audioEnabled: voice },
		});

		session.generateReply({ instructions: plan.opening });
		plan.onStart?.(session);
	},
});

cli.runApp(
	new ServerOptions({
		agent: fileURLToPath(import.meta.url),
		agentName: AGENT_NAME,
		numIdleProcesses: IDLE_PROCESSES,
		wsURL: config.livekitUrl,
		apiKey: config.livekitApiKey,
		apiSecret: config.livekitApiSecret,
	}),
);
