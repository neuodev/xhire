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
	inference,
	type JobContext,
	log,
	metrics,
	ServerOptions,
	type VAD,
} from "@livekit/agents";
import * as silero from "@livekit/agents-plugin-silero";
import { AGENT_NAME, AgentMetadataSchema, type Locale } from "@xhire/common";

import { config } from "@/config";
import { claude, voiceModels } from "@/models";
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

/** Metrics that time a reply: end of turn, the LLM's first token and the TTS's first audio. */
const LOGGED_METRICS = new Set<metrics.AgentMetrics["type"]>([
	"eou_metrics",
	"llm_metrics",
	"tts_metrics",
]);

/** This process's VAD, once it starts loading. */
let vad: Promise<VAD> | null = null;

/** Silero's VAD, loaded once per process: in prewarm, before its first call. */
function loadVad(): Promise<VAD> {
	vad ??= silero.VAD.load({ activationThreshold: VAD_THRESHOLD });
	return vad;
}

/** A chat by text alone. */
function textSession(): AgentSession {
	return new AgentSession({ llm: claude(TEXT_MODEL) });
}

/**
 * A voice call. LiveKit's turn detector hears when the user has finished; Silero's VAD lets them
 * interrupt. The reply starts on the final transcript and is dropped if the user goes on.
 *
 * The CLI command picks the detector, not its key: `dev`, `connect` and `console` run v1 on
 * LiveKit Inference, while `start` (production) runs v1-mini locally, which supports Arabic. v1
 * falls back to v1-mini when the cloud fails. v1 also scores when the agent could say "آه"
 * itself, which LiveKit does not act on yet, so production loses nothing.
 *
 * Interruption is by VAD alone in every command: the user's "آه" under half a second
 * (LiveKit's default minDuration) is ignored, and a longer one stops the agent mid-sentence.
 */
async function voiceSession(locale: Locale): Promise<AgentSession> {
	const session = new AgentSession({
		...voiceModels(locale),
		vad: await loadVad(),
		turnHandling: {
			turnDetection: new inference.TurnDetector({
				apiKey: config.inferenceApiKey,
				apiSecret: config.inferenceApiSecret,
			}),
			interruption: { mode: "vad" },
			preemptiveGeneration: { preemptiveTts: true },
		},
	});
	session.on(AgentSessionEventTypes.MetricsCollected, ({ metrics: metric }) => {
		if (LOGGED_METRICS.has(metric.type)) metrics.logMetrics(metric);
	});
	return session;
}

/** The session a task talks in: a voice call, or a chat by text. */
async function sessionFor({ voice, locale }: { voice: boolean; locale: Locale }) {
	if (voice) return voiceSession(locale);
	return textSession();
}

/** The agent LiveKit runs in each room it is dispatched to. */
export default defineAgent({
	prewarm: () => loadVad(),
	entry: async (ctx: JobContext) => {
		const metadata = AgentMetadataSchema.parse(JSON.parse(ctx.job.metadata));
		await ctx.connect();

		const voice = TASKS[metadata.task].mode === "voice";
		const plan = await prepareTask(ctx, metadata);
		const session = await sessionFor({ voice, locale: metadata.locale });
		// The session closes itself after repeated model errors; end the job with it, so the agent
		// leaves the room and the user's page shows the failure.
		session.on(AgentSessionEventTypes.Close, ({ reason }) => ctx.shutdown(reason));
		// LiveKit drops a model's error silently until it repeats; the reply just never comes.
		session.on(AgentSessionEventTypes.Error, ({ error }) => log().error(error, "model error"));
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
