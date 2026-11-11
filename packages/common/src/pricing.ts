import type { LlmModel, SttModel, TtsModel } from "@/voice";

/**
 * The models we pay for, who serves them, and what they cost: the one price list the engine and
 * the agent record each request's cost with, and web's cost simulator (web/src/cost) estimates
 * with. Every price is in US dollars, as the provider bills it: per million tokens for the
 * models that read and write text, per minute of audio for speech-to-text, per 1,000 characters
 * or per million tokens for text-to-speech. Re-check each source before relying on a figure: model
 * prices move fast.
 *
 * Each model says how it truly bills (Pricing); pricesFor turns that into the flat prices a request
 * pays (Prices), which costOf reads and a row of usage keeps.
 */

/** Who serves a model, and bills us for it. */
export const PROVIDERS = ["cloudflare", "anthropic", "openai", "elevenlabs", "google"] as const;

export type Provider = (typeof PROVIDERS)[number];

/**
 * What one request pays, in USD, each by what it bills; a model bills a few of them, the rest are
 * 0 (pricesFor):
 *
 *   input       per million tokens we send that are not read from a prompt cache
 *   output      per million tokens the model writes; thinking tokens are billed as output too, and
 *               so are the audio tokens Gemini's text-to-speech speaks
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

/** What a model that reads and writes text costs, in USD per million tokens. */
type TokenRates = { input: number; output: number; cacheWrite: number; cacheRead: number };

/** A model's rates for a request whose prompt is over `over` tokens, up to the next tier's. */
type TokenTier = { over: number; rates: TokenRates };

/**
 * How a model truly bills:
 *
 *   tokens        per million tokens, at the rates of the tier its prompt falls in
 *   audio         per minute of audio it listens to
 *   audio-tokens  per million tokens of audio it hears and text it writes back, which Google also
 *                 gives per minute. A request is charged by the minute: the model reports no token
 *                 counts, so the minutes are all we can measure.
 *   characters    per 1,000 characters it speaks
 */
type Pricing =
	| { bills: "tokens"; tiers: readonly [TokenTier, ...TokenTier[]] }
	| { bills: "audio"; perMinute: number }
	| {
			bills: "audio-tokens";
			tokens: { input: number; output: number };
			perMinute: { audio: number; text: number };
	  }
	| { bills: "characters"; per1k: number };

/**
 * A model's provider and how it bills, with `next` for a price the provider has already announced:
 * a request at `from` (ms since the epoch) or later pays that one.
 */
type Priced = { provider: Provider; pricing: Pricing; next?: { from: number; pricing: Pricing } };

/** A model with the same token rates whatever the length of its prompt. */
function buildFlatPricing(rates: TokenRates) {
	return { bills: "tokens", tiers: [{ over: 0, rates }] } as const;
}

/**
 * An open-weight model on Workers AI, as its pricing page gives it: input, output and, for a model
 * that caches, its cached input. What it writes to its cache is billed as input; a model with no
 * cached price (null) reads nothing from a cache, so what it sends again is input too.
 *   { input: 0.95, cached: 0.16, output: 4 } → input 0.95, cacheWrite 0.95, cacheRead 0.16, output 4
 *   { input: 0.1, cached: null, output: 0.3 } → input 0.1, cacheWrite 0.1, cacheRead 0.1, output 0.3
 */
function buildWorkersAiPricing({
	input,
	cached,
	output,
}: {
	input: number;
	cached: number | null;
	output: number;
}) {
	const cacheRead = cached === null ? input : cached;
	return buildFlatPricing({ input, output, cacheWrite: input, cacheRead });
}

/**
 * When Google doubles its Gemini speech prices: January 1, 2027, announced for Gemini 3.8's
 * text-to-speech. Its speech-to-text and Live models double too, we are told (2026-11-10), on a day
 * not yet given; this one is assumed for them. Google gives no time zone, so this takes UTC.
 */
export const GEMINI_SPEECH_RAISE = Date.UTC(2027, 0, 1);

/**
 * The models, by the name we call them: their provider and how they bill. Every voice model a
 * call can run on (voice.ts) has its price here, or the typecheck fails.
 *
 * Clef, Cloudflare's decision models on Workers AI, bill input tokens only: they write no text,
 * answering with a probability for each option, and keep no cache. `clef` is the larger, more
 * accurate one (Qwen 27B base); `clef-flash` the smaller, faster one (Qwen 9B base). Sources:
 * dev.classmethod.jp/en/articles/cloudflare-clef-overview, llmreference.com, checked
 * 2026-10-07; confirm on Cloudflare's Workers AI pricing page.
 *
 * Claude, Anthropic's models: source, platform.claude.com/docs/en/about-claude/pricing, checked
 * 2026-11-02. The Batch API halves every price (BATCH_MULTIPLIER). Haiku 5.5 alone has two tiers,
 * and a request over 100,000 prompt tokens pays the higher prices on all of it.
 *
 * gpt-6-luna, OpenAI's cheapest model, a pipeline's other LLM: $0.10 per million tokens in, $0.01
 * cached, $0.125 written to the cache, $0.50 out. A request over 272,000 prompt tokens pays twice the
 * input and cache prices and 1.5 times the output price on all of it. Source,
 * developers.openai.com/api/docs/models/gpt-6-luna, checked 2026-11-10.
 *
 * The open-weight LLMs a pipeline may try, on Workers AI, by their Workers AI ids: called through our
 * AI Gateway, which bills them to its prepaid credits, at Workers AI's own prices. Source,
 * developers.cloudflare.com/workers-ai/platform/pricing, checked 2026-11-10.
 *
 * ElevenLabs, a call's ears and voice; source, elevenlabs.io/pricing/api:
 * - elevenlabs/scribe-v2-realtime: $0.39 an hour on every plan, so $0.39 / 60 = $0.0065 a
 *   minute. Keyterm prompting would add $0.08 an hour; we send no keyterms. Checked 2026-10-31.
 * - elevenlabs/eleven-v4-turbo: $0.04 per 1,000 characters on every plan; its $0.011 launch
 *   price ended on 2026-10-12. Checked 2026-10-15.
 *
 * Google, a call's ears and voice; source, ai.google.dev/gemini-api/docs/pricing:
 * - google/gemini-3.5-transcribe-live: billed in tokens, $3.50 per million of audio in and $21 per
 *   million of text out, which Google also gives as $0.005 and $0.004 a minute. Checked 2026-11-02.
 *   All four double from GEMINI_SPEECH_RAISE: $7 and $42, $0.01 and $0.008 a minute.
 * - google/gemini-3.8-flash-tts: $0.50 per million tokens of text in and $9 per million of audio
 *   out, until both double on 2027-01-01. Audio is 25 tokens a second: Google says so, and 5.88 s
 *   came back as 147 tokens. Checked 2026-11-02.
 * - google/gemini-3.8-flash-lite-tts: the same, with $6 per million of audio out. Checked 2026-11-02.
 */
export const MODELS = {
	clef: {
		provider: "cloudflare",
		pricing: buildFlatPricing({ input: 0.24, output: 0, cacheWrite: 0, cacheRead: 0 }),
	},
	"clef-flash": {
		provider: "cloudflare",
		pricing: buildFlatPricing({ input: 0.09, output: 0, cacheWrite: 0, cacheRead: 0 }),
	},
	"claude-haiku-5-5": {
		provider: "anthropic",
		pricing: {
			bills: "tokens",
			tiers: [
				{ over: 0, rates: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 } },
				{ over: 100_000, rates: { input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 } },
			],
		},
	},
	"claude-sonnet-5-5": {
		provider: "anthropic",
		pricing: buildFlatPricing({ input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 }),
	},
	"claude-opus-5-5": {
		provider: "anthropic",
		pricing: buildFlatPricing({ input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 }),
	},
	"gpt-6-luna": {
		provider: "openai",
		pricing: {
			bills: "tokens",
			tiers: [
				{ over: 0, rates: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 } },
				{ over: 272_000, rates: { input: 0.2, output: 0.75, cacheWrite: 0.25, cacheRead: 0.02 } },
			],
		},
	},
	"@cf/google/gemma-4-26b-a4b-it": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.1, cached: null, output: 0.3 }),
	},
	"@cf/qwen/qwen3.8-27b": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.45, cached: null, output: 3.2 }),
	},
	"@cf/openai/gpt-oss-120b": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.35, cached: null, output: 0.75 }),
	},
	"@cf/openai/gpt-oss-20b": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.2, cached: null, output: 0.3 }),
	},
	"@cf/meta/llama-4-scout-17b-16e-instruct": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.27, cached: null, output: 0.85 }),
	},
	"@cf/moonshotai/kimi-k2.6": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.95, cached: 0.16, output: 4 }),
	},
	"@cf/moonshotai/kimi-k2.7-code": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.95, cached: 0.19, output: 4 }),
	},
	"@cf/nvidia/nemotron-3-120b-a12b": {
		provider: "cloudflare",
		pricing: buildWorkersAiPricing({ input: 0.5, cached: null, output: 1.5 }),
	},
	"elevenlabs/scribe-v2-realtime": {
		provider: "elevenlabs",
		pricing: { bills: "audio", perMinute: 0.39 / 60 },
	},
	"elevenlabs/eleven-v4-turbo": {
		provider: "elevenlabs",
		pricing: { bills: "characters", per1k: 0.04 },
	},
	"google/gemini-3.5-transcribe-live": {
		provider: "google",
		pricing: {
			bills: "audio-tokens",
			tokens: { input: 3.5, output: 21 },
			perMinute: { audio: 0.005, text: 0.004 },
		},
		next: {
			from: GEMINI_SPEECH_RAISE,
			pricing: {
				bills: "audio-tokens",
				tokens: { input: 7, output: 42 },
				perMinute: { audio: 0.01, text: 0.008 },
			},
		},
	},
	"google/gemini-3.8-flash-tts": {
		provider: "google",
		pricing: buildFlatPricing({ input: 0.5, output: 9, cacheWrite: 0, cacheRead: 0 }),
		next: {
			from: GEMINI_SPEECH_RAISE,
			pricing: buildFlatPricing({ input: 1, output: 18, cacheWrite: 0, cacheRead: 0 }),
		},
	},
	"google/gemini-3.8-flash-lite-tts": {
		provider: "google",
		pricing: buildFlatPricing({ input: 0.5, output: 6, cacheWrite: 0, cacheRead: 0 }),
		next: {
			from: GEMINI_SPEECH_RAISE,
			pricing: buildFlatPricing({ input: 1, output: 12, cacheWrite: 0, cacheRead: 0 }),
		},
	},
} as const satisfies Record<string, Priced> & Record<SttModel | LlmModel | TtsModel, Priced>;

export type Model = keyof typeof MODELS;

/** No token billed: what a model that listens or speaks pays for tokens. */
const NO_TOKENS: TokenRates = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };

/**
 * The rates of the tier a prompt falls in: the last one it is over, or else the first.
 *   Haiku, 100,000 prompt tokens → the first; 100,001 → the second
 */
function pickTierRates(tiers: readonly [TokenTier, ...TokenTier[]], prompt: number): TokenRates {
	const [first, ...others] = tiers;
	return others.reduce((chosen, tier) => (prompt > tier.over ? tier : chosen), first).rates;
}

/**
 * A request's whole prompt, as Anthropic reads it to pick a tier, cached or not:
 *   1,000 input, 2,000 written to the cache, 9,000 read from it → 12,000
 */
function countPromptTokens(tokens: Tokens): number {
	return tokens.inputTokens + tokens.cacheWriteTokens + tokens.cacheReadTokens;
}

/**
 * How a model bills at a time: `next` from its date on. With no time, as for an estimate, `next`
 * too, as what is already announced is what calls will go on paying:
 *   google/gemini-3.8-flash-tts, 2026-12-31 → audio out at $9
 *   google/gemini-3.8-flash-tts, 2027-01-01 → audio out at $18
 *   google/gemini-3.8-flash-tts, no time    → audio out at $18
 */
function pickPricingAt(priced: Priced, at: number | undefined): Pricing {
	if (priced.next === undefined) return priced.pricing;
	if (at !== undefined && at < priced.next.from) return priced.pricing;
	return priced.next.pricing;
}

/**
 * What a request to `model` pays per unit, flat, by how the model bills, what the request used and
 * when it was sent (`at`, in ms since the epoch). Without `tokens`, as for an estimate, the prices of
 * a short prompt; without `at`, the last price announced (pickPricingAt):
 *
 *   claude-haiku-5-5, 12,000 prompt tokens   → input $0.10, output $0.50, cache $0.125 and $0.01
 *   claude-haiku-5-5, 150,000 prompt tokens  → input $0.50, output $2.50, cache $0.625 and $0.05
 *   elevenlabs/scribe-v2-realtime            → audio $0.39 / 60 = $0.0065 a minute
 *   google/gemini-3.5-transcribe-live, 2026-11-02 → audio $0.005 + $0.004 = $0.009 a minute
 *   google/gemini-3.5-transcribe-live        → audio $0.01 + $0.008 = $0.018 a minute
 *   elevenlabs/eleven-v4-turbo               → characters $0.04 per 1,000
 *   google/gemini-3.8-flash-tts, 2026-11-02  → input $0.50, output $9
 */
export function pricesFor(
	model: Model,
	{ tokens, at }: { tokens?: Tokens; at?: number } = {},
): Prices {
	const pricing = pickPricingAt(MODELS[model], at);
	if (pricing.bills === "tokens") {
		const prompt = tokens === undefined ? 0 : countPromptTokens(tokens);
		return { ...pickTierRates(pricing.tiers, prompt), audio: 0, characters: 0 };
	}
	if (pricing.bills === "audio") return { ...NO_TOKENS, audio: pricing.perMinute, characters: 0 };
	if (pricing.bills === "audio-tokens")
		return { ...NO_TOKENS, audio: pricing.perMinute.audio + pricing.perMinute.text, characters: 0 };
	return { ...NO_TOKENS, audio: 0, characters: pricing.per1k };
}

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
 *   28 tokens of text and 147 of audio from google/gemini-3.8-flash-tts, at $0.50 and $9
 *     → (28 × 0.5 + 147 × 9) / 1,000,000 = $0.001337
 */
export function costOf(used: Used, prices: Prices, mode: RequestMode): number {
	const listed = priceTokens(used, prices) + priceMedia(used, prices);
	if (mode === "batch") return listed * BATCH_MULTIPLIER;
	return listed;
}

/**
 * The tokens at their prices, each per million:
 *   10,000 input and 4,000 output at $2 and $10 → (10,000 × 2 + 4,000 × 10) / 1,000,000 = $0.06
 */
function priceTokens(tokens: Tokens, prices: Prices): number {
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
function priceMedia(used: Used, prices: Prices): number {
	return (
		(used.audioMs / MS_PER_MINUTE) * prices.audio +
		(used.characters / CHARACTERS_PER_PRICE) * prices.characters
	);
}
