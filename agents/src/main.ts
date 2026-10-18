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
	type llm,
	log,
	metrics,
	ServerOptions,
	type voice,
} from "@livekit/agents";
import * as silero from "@livekit/agents-plugin-silero";
import { AGENT_NAME, AgentMetadataSchema, type Locale, once } from "@xhire/common";

import { contextNote } from "@/context";
import { claude, voiceModels } from "@/models";
import { type Plan, prepareTask, TASKS } from "@/tasks";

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

/** Silero's VAD, loaded once per process: in prewarm, before its first call. */
const loadVad = once(() => silero.VAD.load({ activationThreshold: VAD_THRESHOLD }));

/** A chat by text alone. */
function textSession(): AgentSession {
	return new AgentSession({ llm: claude(TEXT_MODEL) });
}

/**
 * A voice call. LiveKit's turn detector hears when the user has finished; Silero's VAD lets them
 * interrupt. The reply starts on the final transcript and is dropped if the user goes on.
 *
 * The detector is v1-mini in every command, on our own machine: it supports Arabic and needs no
 * keys. LiveKit's v1 runs only in its cloud, and dev would otherwise pick it over v1-mini.
 *
 * Interruption is by VAD alone in every command: the user's "آه" under half a second
 * (LiveKit's default minDuration) is ignored, and a longer one stops the agent mid-sentence.
 */
async function voiceSession(locale: Locale): Promise<AgentSession> {
	const session = new AgentSession({
		...voiceModels(locale),
		vad: await loadVad(),
		turnHandling: {
			turnDetection: new inference.TurnDetector({ version: "v1-mini" }),
			interruption: { mode: "vad" },
			preemptiveGeneration: { preemptiveTts: true },
		},
	});
	session.on(AgentSessionEventTypes.MetricsCollected, ({ metrics: metric }) => {
		if (LOGGED_METRICS.has(metric.type)) metrics.logMetrics(metric);
	});
	return session;
}

/**
 * A task's agent: its instructions and tools, and its context (Plan.context), read again before
 * each call to the model, including the one after a tool, and added to that call's prompt alone,
 * so the conversation the session keeps never holds a stale copy. It goes after the conversation,
 * in the user's turn and wrapped in CONTEXT_TAG, rather than in the system prompt: the
 * instructions and the conversation before it stay the same from call to call, as a prompt cache
 * needs.
 */
class TaskAgent extends Agent {
	constructor(private readonly plan: Plan) {
		super({ instructions: plan.instructions, tools: plan.tools });
	}

	override async llmNode(
		chatCtx: llm.ChatContext,
		toolCtx: llm.ToolContext,
		modelSettings: voice.ModelSettings,
	) {
		const { context } = this.plan;
		if (context === undefined) return Agent.default.llmNode(this, chatCtx, toolCtx, modelSettings);
		const withContext = chatCtx.copy();
		withContext.addMessage({ role: "user", content: contextNote(context()) });
		return Agent.default.llmNode(this, withContext, toolCtx, modelSettings);
	}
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
			agent: new TaskAgent(plan),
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
	}),
);
