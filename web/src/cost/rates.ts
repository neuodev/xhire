import {
	BATCH_MULTIPLIER,
	egp,
	GEMINI_MODEL,
	GEMINI_SPEECH_RAISE,
	GEMINI_THINKING_MODEL,
	LIVE_MODEL,
	pricesFor,
	REALTIME_MODEL,
	type SttModel,
	type TtsModel,
} from "@xhire/common";

/**
 * Vendor prices and the exchange rate: the only numbers here that come from outside. The
 * models' prices come from @xhire/common's price list, which the engine records real costs
 * with, so an estimate and a bill use the same figures.
 *
 * Every price is in US dollars, as the vendor bills it. The report converts to Egyptian
 * pounds at the very end. Re-check each `source` before relying on a figure: vendor
 * prices move fast. A price marked `assumed` was not published; it is our best guess.
 */

/**
 * Who bills us for a line item, each directly: the model vendors (Clef through Cloudflare's
 * Workers AI, on our Cloudflare invoice) and Apify for LinkedIn. Our own infrastructure (the
 * engine's containers, R2, the call servers) is not costed.
 */
export const VENDORS = ["anthropic", "clef", "google", "openai", "elevenlabs", "apify"] as const;

/** Who bills us for a line item (VENDORS). */
export type Vendor = (typeof VENDORS)[number];

/**
 * Currency. We pay vendors in USD, each dollar at the exchange rate.
 *   $1 at 53 EGP → 53 EGP
 */
export const currency = {
	/** The pounds a dollar buys today, as the simulator opens on. Checked 2026-10-07. */
	usdToEgp: egp(53),
};

/**
 * Claude models, in USD per million tokens (MTok), from the price list the engine records
 * real costs with (@xhire/common, MODELS), where their sources are. The Batch API (`batch:
 * true` on a call) halves every rate, in exchange for results arriving within minutes to hours
 * instead of seconds.
 */
export const claude = {
	"claude-haiku-5-5": pricesFor("claude-haiku-5-5"),
	"claude-sonnet-5-5": pricesFor("claude-sonnet-5-5"),
	"claude-opus-5-5": pricesFor("claude-opus-5-5"),
};

export type ClaudeModel = keyof typeof claude;

/** Fraction of the price left after the Batch API discount. */
export const batchMultiplier = BATCH_MULTIPLIER;

/**
 * Clef, Cloudflare's decision models on Workers AI, in USD per million input tokens, from the
 * same price list. Clef writes no text: it reads a state (here, a candidate's cleaned-up CV and
 * profiles) and up to 64 typed questions, and returns a probability for each answer, so it
 * bills input tokens only. Its context holds 64K tokens. Workers AI's free daily allowance is
 * shared across the account; we ignore it.
 */
export const clef = {
	clef: pricesFor("clef"),
	"clef-flash": pricesFor("clef-flash"),
};

export type ClefModel = keyof typeof clef;

/**
 * Reading a candidate's LinkedIn through HarvestAPI's Apify actors, as the engine does
 * (engine/src/activities/linkedin), paid per item read, with no platform fee:
 *   profile             "Profile details no email ($4 per 1k)" → $0.004 a profile
 *   posts and comments  "$2 per 1k" each, at Apify's base plan → $0.002 an item; "from $1.50 per
 *                       1,000" on higher plans
 * Sources: apify.com/harvestapi/linkedin-profile-posts and …-comments, checked 2026-11-10.
 */
export const apify = {
	usdPerProfile: 0.004,
	usdPerItem: 0.002,
};

/**
 * Speech-to-text, one rate per STT_MODELS id in @xhire/common, in USD per minute of audio we
 * send it, from the same price list the agent records each call's cost with, where its sources
 * are. It listens to the candidate's track for the whole call, silences included.
 */
export const speechToText: Record<SttModel, { usdPerMinute: number }> = {
	"elevenlabs/scribe-v2-realtime": {
		usdPerMinute: pricesFor("elevenlabs/scribe-v2-realtime").audio,
	},
	"google/gemini-3.5-transcribe-live": {
		usdPerMinute: pricesFor("google/gemini-3.5-transcribe-live").audio,
	},
};

/**
 * What Gemini's text-to-speech uses to speak 1,000 characters, which it bills in tokens: tokens of
 * text in, and tokens of audio out. Measured on four Egyptian Arabic interview questions on
 * gemini-3.8-flash-tts, 2026-11-02: 249 characters took 98 tokens of text and 461 of audio.
 *   98 / 249 × 1,000 = 394, 461 / 249 × 1,000 = 1,851
 */
const geminiSpeech = { textTokens: 394, audioTokens: 1_851 };

/**
 * A model that bills speech in tokens, in USD per 1,000 characters, at its last price announced:
 *   google/gemini-3.8-flash-tts at $1 and $18 → (394 × 1 + 1,851 × 18) / 1,000,000 = $0.0337
 */
function usdPer1kSpoken(model: "google/gemini-3.8-flash-tts" | "google/gemini-3.8-flash-lite-tts") {
	const prices = pricesFor(model);
	return (
		(geminiSpeech.textTokens * prices.input + geminiSpeech.audioTokens * prices.output) / 1_000_000
	);
}

/**
 * Text-to-speech, one rate per TTS_MODELS id in @xhire/common, in USD per 1,000 characters
 * of text it speaks, from the same price list, where its sources are.
 */
export const textToSpeech: Record<TtsModel, { usdPer1000Characters: number }> = {
	"elevenlabs/eleven-v4-turbo": {
		usdPer1000Characters: pricesFor("elevenlabs/eleven-v4-turbo").characters,
	},
	"google/gemini-3.8-flash-tts": {
		usdPer1000Characters: usdPer1kSpoken("google/gemini-3.8-flash-tts"),
	},
	"google/gemini-3.8-flash-lite-tts": {
		usdPer1000Characters: usdPer1kSpoken("google/gemini-3.8-flash-lite-tts"),
	},
};

/** The models that hear the candidate, think and speak on their own, instead of the pipeline's three. */
export const SPEECH_MODELS = [
	REALTIME_MODEL,
	LIVE_MODEL,
	GEMINI_MODEL,
	GEMINI_THINKING_MODEL,
] as const;

/** A speech-to-speech model id. */
export type SpeechModel = (typeof SPEECH_MODELS)[number];

/** A model's prices for one kind of token, in USD per million. */
export type TokenPrices = {
	/** Tokens sent for the first time. */
	input: number;
	/** Tokens sent again, read from the model's cache; the input price for a model with none. */
	cached: number;
	/** Tokens the model writes, its thinking included. */
	output: number;
};

/**
 * How a speech-to-speech model bills:
 *
 *   minutes  a flat rate per minute of session, whatever is said
 *   tokens   per million tokens of text and of audio, each in, cached and out, with how many
 *            audio tokens a minute of speech makes, heard and spoken, and the text tokens it
 *            thinks each turn; `raised`, for prices that are a raise already announced, is the
 *            day they start (ms since the epoch), as estimates go on paying them
 *
 * Either way, `vendor` is who bills it: OpenAI or Google.
 */
export type SpeechRates =
	| { bills: "minutes"; vendor: "openai" | "google"; usdPerMinute: number }
	| {
			bills: "tokens";
			vendor: "openai" | "google";
			text: TokenPrices;
			audio: TokenPrices;
			audioTokensPerMinute: { heard: number; spoken: number };
			thinkingTokensPerTurn: number;
			raised?: number;
	  };

/** What Google's speech prices are multiplied by from GEMINI_SPEECH_RAISE: doubled. */
const GEMINI_RAISE_FACTOR = 2;

/**
 * Google's Live models, both the same price, at what they will cost from GEMINI_SPEECH_RAISE
 * (2027-01-01), double today's, as every estimate takes Google's last price announced
 * (@xhire/common, pricesFor). Today: text $0.75 in and $4.50 out, audio $3 in and $12 out, per
 * million tokens. Neither has a context cache, so what is sent again is billed as new. Audio is
 * 25 tokens a second either way, 1,500 a minute: today $3 × 1,500 / 1,000,000 = $0.0045, the
 * "$0.005/min" Google gives for audio in; doubled, $0.009.
 * Source: aistudio.google.com/docs/pricing, checked 2026-11-10.
 *
 *   text  { input: 0.75 × 2 = 1.5, output: 4.5 × 2 = 9 }
 *   audio { input: 3 × 2 = 6, output: 12 × 2 = 24 }
 */
const geminiLive = {
	text: raisedPrices({ input: 0.75, cached: 0.75, output: 4.5 }),
	audio: raisedPrices({ input: 3, cached: 3, output: 12 }),
	audioTokensPerMinute: { heard: 1_500, spoken: 1_500 },
	raised: GEMINI_SPEECH_RAISE,
};

/** Today's Gemini prices at Google's raise: each doubled (GEMINI_RAISE_FACTOR). */
function raisedPrices(today: TokenPrices): TokenPrices {
	return {
		input: today.input * GEMINI_RAISE_FACTOR,
		cached: today.cached * GEMINI_RAISE_FACTOR,
		output: today.output * GEMINI_RAISE_FACTOR,
	};
}

/**
 * Speech-to-speech, one rate per model the agent can run instead of the pipeline
 * (@xhire/common, voice.ts). Not in @xhire/common's price list, as no call records their cost
 * yet: the agent runs them in development only.
 *
 * - gpt-realtime-2.1: text $4 in, $0.40 cached, $24 out; audio $32 in, $0.40 cached, $64 out.
 *   Source: developers.openai.com/api/docs/models/gpt-realtime-2.1, checked 2026-11-10. Its
 *   audio tokens are assumed: one per 100 ms heard and per 50 ms spoken, as third-party
 *   estimates have it (600 and 1,200 a minute); OpenAI publishes none.
 * - gpt-live-1: "$0.05 per minute, billed per second". The backend model it hands its tools to
 *   (gpt-5.6-luna, LiveKit's default) is billed apart and left out: it runs only when a tool
 *   does. Source: developers.openai.com/api/docs/models/gpt-live-1, checked 2026-11-10.
 * - gemini-3.8-live and gemini-3.8-live-extended-thinking: geminiLive above, at Google's doubled
 *   price. The extended model's thinking per turn is assumed, at its middle level; the plain one
 *   does not think.
 *
 * Thinking per turn is assumed, as the pipeline's Claude's is (interview.ts).
 */
export const speechToSpeech: Record<SpeechModel, SpeechRates> = {
	[REALTIME_MODEL]: {
		bills: "tokens",
		vendor: "openai",
		text: { input: 4, cached: 0.4, output: 24 },
		audio: { input: 32, cached: 0.4, output: 64 },
		audioTokensPerMinute: { heard: 600, spoken: 1_200 },
		thinkingTokensPerTurn: 100,
	},
	[LIVE_MODEL]: { bills: "minutes", vendor: "openai", usdPerMinute: 0.05 },
	[GEMINI_MODEL]: { bills: "tokens", vendor: "google", ...geminiLive, thinkingTokensPerTurn: 0 },
	[GEMINI_THINKING_MODEL]: {
		bills: "tokens",
		vendor: "google",
		...geminiLive,
		thinkingTokensPerTurn: 500,
	},
};
