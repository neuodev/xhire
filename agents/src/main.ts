/**
 * Xhire's agent: one LiveKit worker for every task, each a voice call with a candidate. Web
 * dispatches it into a room with metadata naming the task.
 *
 *   pnpm agents dev     connects to LiveKit (LIVEKIT_URL) and waits for dispatches
 */
import { Agent as HttpsAgent } from "node:https";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { type ThinkingConfig, ThinkingLevel } from "@google/genai";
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
	type stt,
	type tts,
	type voice,
} from "@livekit/agents";
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import * as google from "@livekit/agents-plugin-google";
import * as openai from "@livekit/agents-plugin-openai";
import * as silero from "@livekit/agents-plugin-silero";
import {
	AGENT_NAME,
	type AgentMetadata,
	AgentMetadataSchema,
	GEMINI_MODEL,
	type GeminiThinking,
	geminiVoiceName,
	LIVE_MODEL,
	type Locale,
	once,
	REALTIME_MODEL,
	type SttModel,
	safe,
	type Tokens,
	type TtsModel,
	type VoiceModels,
	type VoiceSetup,
} from "@xhire/common";

import { type Archive, buildCallArchive, buildCallFolder } from "@/archive";
import { CachedClaude } from "@/cache";
import { captionCall } from "@/captions";
import { config } from "@/config";
import { wrapContextNote } from "@/context";
import { trackSession } from "@/interview/session";
import { meterClaude } from "@/meter";
import { record } from "@/recording";
import { endSilentCall } from "@/silence";
import { buildGeminiSpeech } from "@/speech";
import { type Plan, prepareTask } from "@/tasks";
import { GeminiSTT } from "@/transcribe";
import { buildCallUsage, type CallUsage, readChargedParty } from "@/usage";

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

/**
 * Model errors a call lives through after LiveKit has given up retrying them: none. LiveKit's
 * default, 3 in a row, keeps a broken call going in silence: a sentence its text-to-speech could
 * not speak is skipped, the candidate reads it in the captions but never hears it, and the count
 * starts again whenever the next sentence plays. Seen on Gemini 3.8 Flash TTS over its quota of 10
 * requests a minute: each reply lost a sentence or two to a 429 and the session never closed. At 0
 * the first such error closes the session (an error close, kept in D1), the agent leaves, and the
 * candidate's page shows the call failed.
 *   a 429 retried 3 times, still a 429 → the call ends
 *   a 429 that passes on its 2nd retry → nothing: LiveKit's own retries absorb it
 */
const MAX_UNRECOVERABLE_ERRORS = 0;

/** Retries of a Claude request that fails before its reply starts, e.g. a connection timeout. */
const CLAUDE_RETRIES = 2;

/**
 * The process's connections to Claude, made at the first call and kept open between turns and
 * calls: the SDK's default closes one after 4 s idle, and reopening it delays each reply and often
 * times out.
 */
const readKeepAliveAgent = once(() => new HttpsAgent({ keepAlive: true }));

/**
 * A call's Claude client, archiving each request it sends (archive.ts), its body as it goes out,
 * then sending it: the archive's upload does not hold the request up. What each request used is
 * read from its response (meter.ts), a cancelled one's too.
 */
function buildClaudeClient({ archive, usage }: { archive: Archive; usage: CallUsage }): Anthropic {
	return new Anthropic({
		apiKey: config.anthropic().apiKey,
		httpAgent: readKeepAliveAgent(),
		maxRetries: CLAUDE_RETRIES,
		fetch: async (url, init) => {
			if (typeof init?.body === "string") archive.storeRequest(init.body);
			const response = await fetch(url, init);
			return meterClaude(response, (tokens) =>
				usage({ type: "claude_usage", timestamp: Date.now(), tokens }),
			);
		},
	});
}

/**
 * Captions a call on a model whose own transcript comes too late (captions.ts): OpenAI's Realtime
 * model only starts transcribing once the speech is committed, at its end, by OpenAI's docs, and a
 * Gemini Live model sends it after the speech too. OpenAI's Live model is left out: its own
 * transcript comes in deltas. A call goes on without captions when there is no key for them.
 */
function captionIfLate({
	ctx,
	session,
	setup,
	locale,
}: {
	ctx: JobContext;
	session: AgentSession;
	setup: VoiceSetup;
	locale: Locale;
}): void {
	if (setup.kind !== "gemini" && setup.kind !== "realtime") return;
	const key = safe(() => config.gemini().apiKey);
	if (key.errored()) {
		log().warn("no GEMINI_API_KEY: this call has no live captions");
		return;
	}
	const model = new GeminiSTT({ apiKey: key.unwrap(), locale, captions: true });
	const stop = captionCall({ room: ctx.room, session, model });
	ctx.addShutdownCallback(async () => stop());
}

/** What a session talks through, by the call's setup. */
function buildTalkingOptions({
	setup,
	instructions,
	backend,
	locale,
	archive,
	usage,
}: {
	setup: VoiceSetup;
	instructions: string;
	backend: string | undefined;
	locale: Locale;
	archive: Archive;
	usage: CallUsage;
}): voice.AgentSessionOptions {
	if (setup.kind === "pipeline")
		return buildPipelineOptions({ models: setup, locale, archive, usage });
	if (setup.kind === "gemini") return { llm: buildGeminiModel({ setup, instructions, archive }) };
	return { llm: buildOpenAiModel({ setup, instructions, backend, archive }) };
}

/**
 * Each speech-to-text model as a pipeline's ears; a model added to STT_MODELS fails the typecheck
 * until it is here.
 */
const STT_PLUGINS: Record<SttModel, (locale: Locale) => stt.STT> = {
	/** Scribe v2 Realtime: it keeps the English terms a candidate mixes into Arabic. */
	"elevenlabs/scribe-v2-realtime": (locale) =>
		new elevenlabs.STT({
			apiKey: config.eleven().apiKey,
			model: "scribe_v2_realtime",
			serverVad: { vadSilenceThresholdSecs: PAUSE_S },
			...LANGUAGES[locale],
		}),
	/** Gemini 3.5 Transcribe: its partial transcripts come about every 0.5 s. */
	"google/gemini-3.5-transcribe-live": (locale) =>
		new GeminiSTT({ apiKey: config.gemini().apiKey, locale, captions: false }),
};

/**
 * What a text-to-speech model needs of its call: the language it speaks in, and where it reports the
 * tokens of a request, for a model billing them.
 */
type SpeechCall = { locale: Locale; usage: CallUsage };

/** Reports one request's tokens to Gemini's text-to-speech as the call's usage. */
function buildSpeechReporter(usage: CallUsage): (tokens: Tokens) => void {
	return (tokens) => usage({ type: "speech_usage", timestamp: Date.now(), tokens });
}

/** Each text-to-speech model as a pipeline's voice, likewise. */
const TTS_PLUGINS: Record<TtsModel, (call: SpeechCall) => tts.TTS> = {
	/** v4 Turbo, which times every word to keep the captions in step (v4 through patches/). */
	"elevenlabs/eleven-v4-turbo": ({ locale }) =>
		new elevenlabs.TTS({
			apiKey: config.eleven().apiKey,
			model: "eleven_v4_turbo",
			voiceId: VOICE_ID,
			language: locale,
		}),
	/** Gemini 3.8 Flash TTS: tokens metered, as LiveKit reports none. */
	"google/gemini-3.8-flash-tts": ({ locale, usage }) =>
		buildGeminiSpeech({
			model: "gemini-3.8-flash-tts",
			apiKey: config.gemini().apiKey,
			locale,
			report: buildSpeechReporter(usage),
		}),
	/** Gemini 3.8 Flash-Lite TTS, likewise. */
	"google/gemini-3.8-flash-lite-tts": ({ locale, usage }) =>
		buildGeminiSpeech({
			model: "gemini-3.8-flash-lite-tts",
			apiKey: config.gemini().apiKey,
			locale,
			report: buildSpeechReporter(usage),
		}),
};

/** A model for each slot, as the setup names them: it hears, thinks and speaks in turn. */
function buildPipelineOptions({
	models,
	locale,
	archive,
	usage,
}: {
	models: VoiceModels;
	locale: Locale;
	archive: Archive;
	usage: CallUsage;
}): voice.AgentSessionOptions {
	return {
		stt: STT_PLUGINS[models.stt](locale),
		/** Claude, each request cached (cache.ts), archived as it is sent, and metered (meter.ts). */
		llm: new CachedClaude({ model: models.llm, client: buildClaudeClient({ archive, usage }) }),
		tts: TTS_PLUGINS[models.tts]({ locale, usage }),
		turnHandling: {
			turnDetection: new inference.TurnDetector({ version: "v1-mini" }),
			interruption: { mode: "vad" },
			preemptiveGeneration: { preemptiveTts: true },
		},
	};
}

/**
 * OpenAI's Realtime or Live model. What it is asked is kept as Claude's requests are, though only
 * its instructions: the audio goes straight to it. Live's tools are held by a backend model, which
 * has a prompt of its own (`backend`, tasks/live.ts).
 */
function buildOpenAiModel({
	setup,
	instructions,
	backend,
	archive,
}: {
	setup: Extract<VoiceSetup, { kind: "realtime" | "live" }>;
	instructions: string;
	backend: string | undefined;
	archive: Archive;
}): openai.realtime.RealtimeModel | openai.realtime.GPTLiveModel {
	const apiKey = config.openai().apiKey;
	if (setup.kind === "realtime") {
		archive.storeRequest(
			JSON.stringify({ model: REALTIME_MODEL, voice: setup.voice, instructions }),
		);
		return new openai.realtime.RealtimeModel({
			model: REALTIME_MODEL,
			voice: setup.voice,
			apiKey,
		});
	}
	archive.storeRequest(
		JSON.stringify({ model: LIVE_MODEL, voice: setup.voice, instructions, backend }),
	);
	return new openai.realtime.GPTLiveModel({
		model: LIVE_MODEL,
		voice: setup.voice,
		apiKey,
		responsesOptions: { instructions: backend },
	});
}

/**
 * Gemini's sliding window, at its default settings. Without it Google ends an audio session at 15
 * minutes, inside a screening interview's 15 plus overtime; with it a session has no such limit.
 * The plugin itself resumes the session when Google resets its connection, about every 10 minutes.
 */
const GEMINI_COMPRESSION = { slidingWindow: {} };

/** Each thinking level as Google's SDK names it; a level added fails the typecheck until it is here. */
const THINKING_LEVELS = {
	low: ThinkingLevel.LOW,
	medium: ThinkingLevel.MEDIUM,
	high: ThinkingLevel.HIGH,
} as const satisfies Record<GeminiThinking, ThinkingLevel>;

/**
 * How the call's Gemini Live model is told to think, which Google is strict about either way: the
 * extended model refuses a session without a level, and the plain one a session with one.
 *   gemini-3.8-live                         → nothing
 *   gemini-3.8-live-extended-thinking, high → { thinkingLevel: HIGH }
 */
function readThinkingConfig(
	setup: Extract<VoiceSetup, { kind: "gemini" }>,
): ThinkingConfig | undefined {
	if (setup.model === GEMINI_MODEL) return undefined;
	return { thinkingLevel: THINKING_LEVELS[setup.thinking] };
}

/**
 * A Gemini Live model. What it is asked is kept as Claude's requests are, though only its
 * instructions and how it thinks: the audio goes straight to it. The instructions are given here, so
 * they open the session as its system instruction; the agent's copy of them then changes nothing. It
 * is given no language, as Google's native audio models refuse one and follow the prompt's instead.
 */
function buildGeminiModel({
	setup,
	instructions,
	archive,
}: {
	setup: Extract<VoiceSetup, { kind: "gemini" }>;
	instructions: string;
	archive: Archive;
}): google.realtime.RealtimeModel {
	const thinkingConfig = readThinkingConfig(setup);
	archive.storeRequest(
		JSON.stringify({ model: setup.model, voice: setup.voice, thinkingConfig, instructions }),
	);
	return new google.realtime.RealtimeModel({
		model: setup.model,
		voice: geminiVoiceName(setup.voice),
		apiKey: config.gemini().apiKey,
		instructions,
		thinkingConfig,
		contextWindowCompression: GEMINI_COMPRESSION,
	});
}

/**
 * What the call's models use, recorded. A call on OpenAI's or Gemini's models records nothing:
 * model_usage has no such provider, and they are development's experiment, never billed to a job.
 */
async function loadCallUsage(ctx: JobContext, metadata: AgentMetadata): Promise<CallUsage> {
	if (metadata.voice.kind !== "pipeline") return () => {};
	return buildCallUsage({
		ctx,
		charged: await readChargedParty(metadata.applicationId),
		task: metadata.task,
		models: metadata.voice,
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
 *
 * In development the call may run on OpenAI's Realtime or Live model (buildOpenAiModel) or a Gemini Live
 * model (buildGeminiModel) instead: it hears, thinks and speaks by itself, and decides when a turn ends.
 * The VAD stays, as OpenAI's Live needs it to be interrupted at all.
 */
async function buildVoiceSession({
	setup,
	instructions,
	backend,
	locale,
	archive,
	usage,
}: {
	setup: VoiceSetup;
	instructions: string;
	backend: string | undefined;
	locale: Locale;
	archive: Archive;
	usage: CallUsage;
}): Promise<AgentSession> {
	const vad = await loadVad();
	const session = new AgentSession({
		...buildTalkingOptions({ setup, instructions, backend, locale, archive, usage }),
		vad,
		connOptions: { maxUnrecoverableErrors: MAX_UNRECOVERABLE_ERRORS },
	});
	/**
	 * A pipeline's voice can fail with no error at all, its replies only text (silence.ts); the call
	 * ends at the first one. A speech-to-speech model's audio is its reply, so only a pipeline is watched.
	 */
	if (setup.kind === "pipeline") endSilentCall(session);
	session.on(AgentSessionEventTypes.MetricsCollected, ({ metrics: metric }) => {
		if (LOGGED_METRICS.has(metric.type)) metrics.logMetrics(metric);
		usage(metric);
	});

	/**
	 * The transcript, with the tool calls, archived anew as each line is added and at the end. Each line
	 * keeps its time, which LiveKit leaves out by default, for reading calls joined again in order.
	 */
	const archiveTranscript = () =>
		archive.storeTranscript(session.history.toJSON({ excludeTimestamp: false }));
	session.on(AgentSessionEventTypes.ConversationItemAdded, archiveTranscript);
	session.on(AgentSessionEventTypes.Close, archiveTranscript);
	return session;
}

/**
 * A task's agent: its instructions and tools, and its context (Plan.readContext), read again before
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
		const { readContext } = this.plan;
		if (readContext === undefined)
			return Agent.default.llmNode(this, chatCtx, toolCtx, modelSettings);
		const withContext = chatCtx.copy();
		withContext.addMessage({ role: "user", content: wrapContextNote(readContext()) });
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
		const folder = buildCallFolder({ applicationId: metadata.applicationId, task: metadata.task });

		/** This instance of the interview's room, so a call joined again keeps files of its own. */
		const roomSid = await ctx.room.getSid();
		const session = await buildVoiceSession({
			setup: metadata.voice,
			instructions: plan.instructions,
			backend: plan.backend,
			locale: metadata.locale,
			archive: buildCallArchive({ folder, room: roomSid }),
			usage: await loadCallUsage(ctx, metadata),
		});

		/** Kept in D1 as the call goes on, with the job waiting for its last write as it shuts down. */
		trackSession({
			session,
			applicationId: metadata.applicationId,
			interviewId: metadata.interviewId,
			roomSid,
			onClose: (closing) => ctx.addShutdownCallback(() => closing),
		});

		/**
		 * The session closes itself on a model error LiveKit gave up retrying (MAX_UNRECOVERABLE_ERRORS),
		 * logging it as "AgentSession is closing due to an unrecoverable error". The job ends with it, so
		 * the agent leaves the room and the user's page shows the failure.
		 */
		session.on(AgentSessionEventTypes.Close, ({ reason }) => ctx.shutdown(reason));
		/** Every model error, a recoverable one too (a fallback taking over), with the model that failed. */
		session.on(AgentSessionEventTypes.Error, ({ error }) => log().error(error, "model error"));
		await session.start({ agent: new TaskAgent(plan), room: ctx.room });
		// Every call is recorded, into its folder beside its request and transcript.
		record(ctx, folder);
		captionIfLate({ ctx, session, setup: metadata.voice, locale: metadata.locale });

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
