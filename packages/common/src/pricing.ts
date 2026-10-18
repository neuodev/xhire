/**
 * The models we pay for, who serves them, and what they cost: the one price list the engine
 * records each request's cost with, and web's cost simulator (web/src/cost) estimates with.
 * Every price is in US dollars per million tokens, as the provider bills it. Re-check each
 * source before relying on a figure: model prices move fast. A price marked `assumed` was not
 * published; it is our best guess.
 */

/** Who serves a model, and bills us for it. */
export const PROVIDERS = ["cloudflare", "anthropic"] as const;

export type Provider = (typeof PROVIDERS)[number];

/**
 * What a model costs, in USD per million tokens (MTok):
 *
 *   input       tokens we send that are not read from a prompt cache
 *   output      tokens the model writes; thinking tokens are billed as output too
 *   cacheWrite  tokens written into the cache the first time a prefix is sent
 *   cacheRead   tokens served from the cache on later requests with the same prefix
 */
export type Prices = { input: number; output: number; cacheWrite: number; cacheRead: number };

/**
 * The models, by the name we call them: their provider and their prices.
 *
 * Clef, Cloudflare's decision models on Workers AI, bill input tokens only: they write no text,
 * answering with a probability for each option, and keep no cache. `clef` is the larger, more
 * accurate one (Qwen 27B base); `clef-flash` the smaller, faster one (Qwen 9B base). Sources:
 * dev.classmethod.jp/en/articles/cloudflare-clef-overview, llmreference.com, checked
 * 2026-10-07; confirm on Cloudflare's Workers AI pricing page.
 *
 * Claude, Anthropic's models: source, Anthropic's API pricing, as listed on 2026-10-06. The
 * Batch API halves every price (BATCH_MULTIPLIER).
 */
export const MODELS = {
	clef: { provider: "cloudflare", prices: { input: 0.24, output: 0, cacheWrite: 0, cacheRead: 0 } },
	"clef-flash": {
		provider: "cloudflare",
		prices: { input: 0.09, output: 0, cacheWrite: 0, cacheRead: 0 },
	},
	"claude-haiku-5-5": {
		provider: "anthropic",
		/** Assumed: Anthropic's usual 1.25x input for cache writes and 0.1x for reads. */
		prices: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
	},
	"claude-sonnet-5-5": {
		provider: "anthropic",
		prices: { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.2 },
	},
	"claude-opus-5-5": {
		provider: "anthropic",
		prices: { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
	},
} as const satisfies Record<string, { provider: Provider; prices: Prices }>;

export type Model = keyof typeof MODELS;

/** Fraction of the price left after Anthropic's Batch API discount. */
export const BATCH_MULTIPLIER = 0.5;

/**
 * How a request reached its model: straight to the API, answered in the same call (`direct`;
 * Clef always), or through Anthropic's Batch API, answered within 24 hours and billed at
 * BATCH_MULTIPLIER of the list prices (`batch`).
 */
export const REQUEST_MODES = ["direct", "batch"] as const;

export type RequestMode = (typeof REQUEST_MODES)[number];

/** Prices are per million tokens. */
const MILLION = 1_000_000;

/** The tokens a request used, by how each is billed. */
export type Tokens = {
	inputTokens: number;
	outputTokens: number;
	cacheWriteTokens: number;
	cacheReadTokens: number;
};

/**
 * What the tokens cost at these list prices, sent this way, in USD:
 *   26,050 input tokens of clef, direct, at $0.24 per million
 *     → 26,050 × 0.24 / 1,000,000 = $0.006252
 *   10,000 input and 4,000 output tokens of claude-sonnet-5-5, batch, at $2 and $10
 *     → (10,000 × 2 + 4,000 × 10) / 1,000,000 × 0.5 = $0.03
 */
export function costOf(tokens: Tokens, prices: Prices, mode: RequestMode): number {
	const listed =
		(tokens.inputTokens * prices.input +
			tokens.outputTokens * prices.output +
			tokens.cacheWriteTokens * prices.cacheWrite +
			tokens.cacheReadTokens * prices.cacheRead) /
		MILLION;
	if (mode === "batch") return listed * BATCH_MULTIPLIER;
	return listed;
}
