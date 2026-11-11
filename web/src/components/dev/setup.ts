import {
	DEFAULT_SETUP,
	GEMINI_MODEL,
	GEMINI_THINKING,
	GEMINI_THINKING_MODEL,
	type GeminiVoice,
	LIVE_MODEL,
	LIVE_VOICES,
	REALTIME_MODEL,
	REALTIME_VOICES,
	type VoiceSetup,
} from "@xhire/common";

/**
 * Development only: the rules of the voice dialog (dev/voice.tsx), apart from it so each is tested
 * on its own. A setup is what the call talks through (@xhire/common, VoiceSetupSchema); the dialog
 * picks what it runs on first, then that kind's own parts.
 */

/**
 * What a call may run on, as the dialog's first field lists it: the pipeline's three models, or one
 * model that hears, thinks and speaks; Gemini Live's two models apart, as only one thinks.
 */
export const SETUP_KINDS = ["pipeline", "realtime", "live", "gemini", "gemini-thinking"] as const;

/** What a call may run on (SETUP_KINDS). */
export type SetupKind = (typeof SETUP_KINDS)[number];

/** The model each kind but the pipeline runs on, as its label names it. */
export const MODEL_BY_KIND: Record<Exclude<SetupKind, "pipeline">, string> = {
	realtime: REALTIME_MODEL,
	live: LIVE_MODEL,
	gemini: GEMINI_MODEL,
	"gemini-thinking": GEMINI_THINKING_MODEL,
};

/**
 * What a setup runs on:
 *   { kind: "pipeline", … }                                         → pipeline
 *   { kind: "gemini", model: "gemini-3.8-live-extended-thinking", … } → gemini-thinking
 */
export function readSetupKind(setup: VoiceSetup): SetupKind {
	if (setup.kind !== "gemini") return setup.kind;
	if (setup.model === GEMINI_THINKING_MODEL) return "gemini-thinking";
	return "gemini";
}

/** The voice OpenAI's Realtime model starts on: its list's first. */
const [REALTIME_VOICE] = REALTIME_VOICES;

/** The voice OpenAI's Live model starts on: its list's first. */
const [LIVE_VOICE] = LIVE_VOICES;

/** The voice a Gemini Live model starts on: LiveKit's own default, a male one. */
const GEMINI_VOICE: GeminiVoice = "puck";

/** How much Gemini's thinking model thinks to start with: the least. */
const [LEAST_THINKING] = GEMINI_THINKING;

/**
 * The setup a kind starts on, as the dialog switches to it; its parts are then each the dialog's
 * to change:
 *   pipeline         → the pipeline's usual models (DEFAULT_SETUP)
 *   realtime         → gpt-realtime-2.1 in cedar
 *   gemini-thinking  → gemini-3.8-live-extended-thinking in puck, thinking low
 */
export function buildStartingSetup(kind: SetupKind): VoiceSetup {
	if (kind === "pipeline") return DEFAULT_SETUP;
	if (kind === "realtime") return { kind, voice: REALTIME_VOICE };
	if (kind === "live") return { kind, voice: LIVE_VOICE };
	if (kind === "gemini") return { kind, model: GEMINI_MODEL, voice: GEMINI_VOICE };
	return {
		kind: "gemini",
		model: GEMINI_THINKING_MODEL,
		voice: GEMINI_VOICE,
		thinking: LEAST_THINKING,
	};
}

/**
 * A setup in one line, by its models' ids and its voice, as the palette shows it beside its command:
 *   pipeline         → "google/gemini-3.5-transcribe-live · claude-haiku-5-5 · google/gemini-3.8-flash-tts"
 *   realtime         → "gpt-realtime-2.1 · cedar"
 *   gemini-thinking  → "gemini-3.8-live-extended-thinking · puck · low"
 */
export function describeSetup(setup: VoiceSetup): string {
	if (setup.kind === "pipeline") return [setup.stt, setup.llm, setup.tts].join(" · ");
	if (setup.kind === "realtime") return `${REALTIME_MODEL} · ${setup.voice}`;
	if (setup.kind === "live") return `${LIVE_MODEL} · ${setup.voice}`;
	if (setup.model === GEMINI_THINKING_MODEL)
		return `${setup.model} · ${setup.voice} · ${setup.thinking}`;
	return `${setup.model} · ${setup.voice}`;
}
