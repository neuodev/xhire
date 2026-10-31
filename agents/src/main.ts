/**
 * Xhire's agent: one LiveKit worker for every task, each a voice call with a candidate. Web
 * dispatches it into a room with metadata naming the task.
 *
 *   pnpm agents dev     connects to LiveKit (LIVEKIT_URL) and waits for dispatches
 */
import { Agent as HttpsAgent } from "node:https";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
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
import * as anthropic from "@livekit/agents-plugin-anthropic";
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import * as silero from "@livekit/agents-plugin-silero";
import { AGENT_NAME, AgentMetadataSchema, type Locale, once, VOICE_MODELS } from "@xhire/common";

import { type Archive, callArchive, callFolder } from "@/archive";
import { config } from "@/config";
import { contextNote } from "@/context";
import { record } from "@/recording";
import { type Plan, prepareTask } from "@/tasks";
import { type CallUsage, callUsage, chargedTo } from "@/usage";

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

/**
 * The interviewer's voice, from ElevenLabs' voice library: a male voice that speaks Egyptian
 * Arabic. Without one the plugin speaks in "Will", an American English voice, whose Arabic sounds
 * of the Gulf.
 */
const VOICE_ID = "QfMIySsRuJWjZPZCnDQp";

/**
 * Seconds of silence after which ElevenLabs commits what it heard as a final transcript. LiveKit's
 * agent session never flushes speech-to-text itself; it ends a turn on its own voice detection
 * and turn detector, from the final transcripts it has, so ElevenLabs must commit each utterance
 * by itself, before the 0.55 s Silero waits.
 */
const PAUSE_S = 0.5;

/**
 * The language a call is heard in, and the ones its speakers mix in: Arabic calls keep the
 * English terms in an Arabic sentence in Latin letters ("... fel Architecture"); English calls are
 * English.
 */
const LANGUAGES: Record<Locale, { languageCode: string; secondaryLanguages?: string[] }> = {
	ar: { languageCode: "ar", secondaryLanguages: ["en"] },
	en: { languageCode: "en" },
};

/** Retries of a Claude request that fails before its reply starts, e.g. a connection timeout. */
const CLAUDE_RETRIES = 2;

/**
 * The process's connections to Claude, made at the first call and kept open between turns and
 * calls: the SDK's default closes one after 4 s idle, and reopening it delays each reply and often
 * times out.
 */
const keepAlive = once(() => new HttpsAgent({ keepAlive: true }));

/**
 * A call's Claude client, archiving each request it sends (archive.ts), its body as it goes out,
 * then sending it: the archive's upload does not hold the request up.
 */
function claudeClient(archive: Archive): Anthropic {
	return new Anthropic({
		apiKey: config.anthropic().apiKey,
		httpAgent: keepAlive(),
		maxRetries: CLAUDE_RETRIES,
		fetch: (url, init) => {
			if (typeof init?.body === "string") archive.request(init.body);
			return fetch(url, init);
		},
	});
}

/**
 * A voice call. LiveKit's turn detector hears when the user has finished; Silero's VAD lets them
 * interrupt. The reply starts on the final transcript and is dropped if the user goes on. What
 * its models use is recorded as LiveKit reports it (usage.ts).
 *
 * The detector is v1-mini in every command, on our own machine: it supports Arabic and needs no
 * keys. LiveKit's v1 runs only in its cloud, and dev would otherwise pick it over v1-mini.
 *
 * Interruption is by VAD alone in every command: the user's "آه" under half a second
 * (LiveKit's default minDuration) is ignored, and a longer one stops the agent mid-sentence.
 */
async function voiceSession({
	locale,
	archive,
	usage,
}: {
	locale: Locale;
	archive: Archive;
	usage: CallUsage;
}): Promise<AgentSession> {
	const apiKey = config.eleven().apiKey;
	const session = new AgentSession({
		/** Scribe v2 Realtime: it keeps the English terms a candidate mixes into Arabic. */
		stt: new elevenlabs.STT({
			apiKey,
			model: "scribe_v2_realtime",
			serverVad: { vadSilenceThresholdSecs: PAUSE_S },
			...LANGUAGES[locale],
		}),
		/** Claude, each request archived as it is sent. */
		llm: new anthropic.LLM({ model: VOICE_MODELS.llm, client: claudeClient(archive) }),
		/** v4 Turbo, which times every word to keep the captions in step (v4 through patches/). */
		tts: new elevenlabs.TTS({
			apiKey,
			model: "eleven_v4_turbo",
			voiceId: VOICE_ID,
			language: locale,
		}),
		vad: await loadVad(),
		turnHandling: {
			turnDetection: new inference.TurnDetector({ version: "v1-mini" }),
			interruption: { mode: "vad" },
			preemptiveGeneration: { preemptiveTts: true },
		},
	});
	session.on(AgentSessionEventTypes.MetricsCollected, ({ metrics: metric }) => {
		if (LOGGED_METRICS.has(metric.type)) metrics.logMetrics(metric);
		usage(metric);
	});

	/** The transcript, with the tool calls, archived anew as each line is added and at the end. */
	const archiveTranscript = () => archive.transcript(session.history.toJSON());
	session.on(AgentSessionEventTypes.ConversationItemAdded, archiveTranscript);
	session.on(AgentSessionEventTypes.Close, archiveTranscript);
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

/** The agent LiveKit runs in each room it is dispatched to. */
export default defineAgent({
	prewarm: () => loadVad(),
	entry: async (ctx: JobContext) => {
		const metadata = AgentMetadataSchema.parse(JSON.parse(ctx.job.metadata));
		await ctx.connect();

		const plan = await prepareTask(ctx, metadata);
		const folder = callFolder({ applicationId: metadata.applicationId, task: metadata.task });
		const session = await voiceSession({
			locale: metadata.locale,
			// This instance of the interview's room, so a call joined again keeps files of its own.
			archive: callArchive({ folder, room: await ctx.room.getSid() }),
			usage: callUsage({
				ctx,
				charged: await chargedTo(metadata.applicationId),
				task: metadata.task,
			}),
		});
		// The session closes itself after repeated model errors; end the job with it, so the agent
		// leaves the room and the user's page shows the failure.
		session.on(AgentSessionEventTypes.Close, ({ reason }) => ctx.shutdown(reason));
		// LiveKit drops a model's error silently until it repeats; the reply just never comes.
		session.on(AgentSessionEventTypes.Error, ({ error }) => log().error(error, "model error"));
		await session.start({ agent: new TaskAgent(plan), room: ctx.room });
		// Every call is recorded, into its folder beside its request and transcript.
		record(ctx, folder);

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
