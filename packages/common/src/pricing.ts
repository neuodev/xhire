import type { LlmModel, SttModel, TtsModel } from "@/voice";

/**
 * The models we pay for, who serves them, and what they cost: the one price list the engine and
 * the agent record each request's cost with, and web's cost simulator (web/src/cost) estimates
 * with. Every price is in US dollars, as the provider bills it: per million tokens for the
 * models that read and write text, per minute of audio for speech-to-text, per 1,000 characters
 * for text-to-speech. Re-check each source before relying on a figure: model prices move fast.
 * A price marked `assumed` was not published; it is our best guess.
 */

/** Who serves a model, and bills us for it. */
export const PROVIDERS = ["cloudflare", "anthropic", "elevenlabs"] as const;

export type Provider = (typeof PROVIDERS)[number];

/**
 * What a model costs, in USD, each by what it bills; a model bills a few of them, the rest
 * are 0:
 *
 *   input       per million tokens we send that are not read from a prompt cache
 *   output      per million tokens the model writes; thinking tokens are billed as output too
 *   cacheWrite  per million tokens written into the cache the first time a prefix is sent
 *   cacheRead   per million tokens served from the cache on later requests with the same prefix
 *   audio       per minute of audio speech-to-text listens to, silences included
 *   characters  per 1,000 characters text-to-speech speaks
 */
export type Prices = {
	input: number;
	output: number;
	cacheWrite: number;
	cacheRead: number;
	audio: number;
	characters: number;
};

/** A model's provider and its prices. */
type Priced = { provider: Provider; prices: Prices };

/** A model that bills nothing per minute of audio or per character: one that reads text. */
const TEXT_ONLY = { audio: 0, characters: 0 } as const;

/** A model that bills no tokens: one that listens or speaks. */
const NO_TOKENS = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 } as const;

/**
 * The models, by the name we call them: their provider and their prices. Every voice model a
 * call can run on (voice.ts) has its price here, or the typecheck fails.
 *
 * Clef, Cloudflare's decision models on Workers AI, bill input tokens only: they write no text,
 * answering with a probability for each option, and keep no cache. `clef` is the larger, more
 * accurate one (Qwen 27B base); `clef-flash` the smaller, faster one (Qwen 9B base). Sources:
 * dev.classmethod.jp/en/articles/cloudflare-clef-overview, llmreference.com, checked
 * 2026-10-07; confirm on Cloudflare's Workers AI pricing page.
 *
 * Claude, Anthropic's models: source, Anthropic's API pricing, as listed on 2026-10-06. The
 * Batch API halves every price (BATCH_MULTIPLIER).
 *
 * ElevenLabs, a call's ears and voice; source, elevenlabs.io/pricing/api:
 * - elevenlabs/scribe-v2-realtime: $0.39 an hour on every plan, so $0.39 / 60 = $0.0065 a
 *   minute. Keyterm prompting would add $0.08 an hour; we send no keyterms. Checked 2026-10-31.
 * - elevenlabs/eleven-v4-turbo: $0.04 per 1,000 characters on every plan; its $0.011 launch
 *   price ended on 2026-10-12. Checked 2026-10-15.
 */
export const MODELS = {
	clef: {
		provider: "cloudflare",
		prices: { input: 0.24, output: 0, cacheWrite: 0, cacheRead: 0, ...TEXT_ONLY },
	},
	"clef-flash": {
		provider: "cloudflare",
		prices: { input: 0.09, output: 0, cacheWrite: 0, cacheRead: 0, ...TEXT_ONLY },
	},
	"claude-haiku-5-5": {
		provider: "anthropic",
		/** Assumed: Anthropic's usual 1.25x input for cache writes and 0.1x for reads. */
		prices: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01, ...TEXT_ONLY },
	},
	"claude-sonnet-5-5": {
		provider: "anthropic",
		prices: { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.2, ...TEXT_ONLY },
	},
	"claude-opus-5-5": {
		provider: "anthropic",
		prices: { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2, ...TEXT_ONLY },
	},
	"elevenlabs/scribe-v2-realtime": {
		provider: "elevenlabs",
		prices: { ...NO_TOKENS, audio: 0.39 / 60, characters: 0 },
	},
	"elevenlabs/eleven-v4-turbo": {
		provider: "elevenlabs",
		prices: { ...NO_TOKENS, audio: 0, characters: 0.04 },
	},
} as const satisfies Record<string, Priced> & Record<SttModel | LlmModel | TtsModel, Priced>;

export type Model = keyof typeof MODELS;

/** Fraction of the price left after Anthropic's Batch API discount. */
export const BATCH_MULTIPLIER = 0.5;

/**
 * How a request reached its model: straight to the API, answered in the same call (`direct`;
 * Clef and every voice model always), or through Anthropic's Batch API, answered within 24
 * hours and billed at BATCH_MULTIPLIER of the list prices (`batch`).
 */
export const REQUEST_MODES = ["direct", "batch"] as const;

export type RequestMode = (typeof REQUEST_MODES)[number];

/** Token prices are per million tokens. */
const MILLION = 1_000_000;

/** Audio prices are per minute; audio is counted in milliseconds. */
const MS_PER_MINUTE = 60_000;

/** Character prices are per 1,000 characters. */
const CHARACTERS_PER_PRICE = 1_000;

/** The tokens a request used, by how each is billed. */
export type Tokens = {
	inputTokens: number;
	outputTokens: number;
	cacheWriteTokens: number;
	cacheReadTokens: number;
};

/**
 * Everything a request used, by how each is billed: its tokens, the milliseconds of audio
 * speech-to-text listened to, and the characters text-to-speech spoke. A model uses only what
 * it bills; the rest are 0.
 */
export type Used = Tokens & { audioMs: number; characters: number };

/** A request to a model that reads text: its tokens, and no audio or characters. */
export function textOnly(tokens: Tokens): Used {
	return { ...tokens, audioMs: 0, characters: 0 };
}

/**
 * What a request cost at these list prices, sent this way, in USD:
 *   26,050 input tokens of clef, direct, at $0.24 per million
 *     → 26,050 × 0.24 / 1,000,000 = $0.006252
 *   10,000 input and 4,000 output tokens of claude-sonnet-5-5, batch, at $2 and $10
 *     → (10,000 × 2 + 4,000 × 10) / 1,000,000 × 0.5 = $0.03
 *   90,000 ms of audio to elevenlabs/scribe-v2-realtime, at $0.0065 a minute
 *     → 90,000 / 60,000 × 0.0065 = $0.00975
 *   250 characters from elevenlabs/eleven-v4-turbo, at $0.04 per 1,000
 *     → 250 / 1,000 × 0.04 = $0.01
 */
export function costOf(used: Used, prices: Prices, mode: RequestMode): number {
	const listed = tokensCost(used, prices) + mediaCost(used, prices);
	if (mode === "batch") return listed * BATCH_MULTIPLIER;
	return listed;
}

/**
 * The tokens at their prices, each per million:
 *   10,000 input and 4,000 output at $2 and $10 → (10,000 × 2 + 4,000 × 10) / 1,000,000 = $0.06
 */
function tokensCost(tokens: Tokens, prices: Prices): number {
	return (
		(tokens.inputTokens * prices.input +
			tokens.outputTokens * prices.output +
			tokens.cacheWriteTokens * prices.cacheWrite +
			tokens.cacheReadTokens * prices.cacheRead) /
		MILLION
	);
}

/**
 * The audio and characters at their prices, per minute and per 1,000:
 *   90,000 ms at $0.0065 a minute → 90,000 / 60,000 × 0.0065 = $0.00975
 *   250 characters at $0.04 per 1,000 → 250 / 1,000 × 0.04 = $0.01
 */
function mediaCost(used: Used, prices: Prices): number {
	return (
		(used.audioMs / MS_PER_MINUTE) * prices.audio +
		(used.characters / CHARACTERS_PER_PRICE) * prices.characters
	);
}
