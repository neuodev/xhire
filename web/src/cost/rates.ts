/**
 * Vendor prices and the exchange rate: the only numbers here that come from outside.
 *
 * Every price is in US dollars, as the vendor bills it. The report converts to Egyptian
 * pounds at the very end. Re-check each `source` before relying on a figure: vendor
 * prices move fast. A price marked `assumed` was not published; it is our best guess.
 */

/**
 * Currency. We pay vendors in USD with an Egyptian card, so each dollar costs us the
 * exchange rate plus whatever the bank adds on foreign-currency payments.
 */
export const currency = {
	/** EGP per USD. Checked 2026-10-07. */
	usdToEgp: 53,
	/**
	 * Bank surcharge on paying a USD invoice with an EGP card, as a fraction (0.05 = 5%).
	 * Assumed: varies by bank and card; ask ours.
	 */
	cardFxFee: 0.05,
};

/**
 * Claude models, in USD per million tokens (MTok).
 *
 * - input: tokens we send that are not read from the prompt cache.
 * - cacheWrite: tokens written into the cache the first time a prefix is sent (5-minute cache).
 * - cacheRead: tokens served from the cache on later calls with the same prefix.
 * - output: tokens the model writes. Thinking tokens are billed as output too.
 *
 * The Batch API (`batch: true` on a call) halves every one of these rates, in exchange for
 * results arriving within minutes to hours instead of seconds.
 *
 * Source: Anthropic API pricing, as listed on 2026-10-06.
 */
export const claude = {
	"claude-haiku-5-5": {
		input: 0.1,
		/** Assumed: Anthropic's usual 1.25x input for cache writes and 0.1x for reads. */
		cacheWrite: 0.125,
		cacheRead: 0.01,
		output: 0.5,
	},
	"claude-sonnet-5-5": { input: 2, cacheWrite: 2.5, cacheRead: 0.2, output: 10 },
	"claude-opus-5-5": { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
};

export type ClaudeModel = keyof typeof claude;

/** Fraction of the price left after the Batch API discount. */
export const batchMultiplier = 0.5;

/**
 * Clef, Cloudflare's decision models on Workers AI, in USD per million input tokens.
 * Clef writes no text: it reads a state (here, a candidate's cleaned-up CV and profiles)
 * and up to 64 typed questions (yes/no, multiple choice, a score on a scale), and returns
 * a probability for each answer. It bills input tokens only; no source lists an output
 * price. Its context holds 64K tokens.
 * - clef: the larger, more accurate model (Qwen 27B base).
 * - clef-flash: the smaller, faster one (Qwen 9B base).
 * Workers AI's free daily allowance is shared across the account; we ignore it.
 * Sources: dev.classmethod.jp/en/articles/cloudflare-clef-overview, llmreference.com,
 * checked 2026-10-07. Confirm on Cloudflare's Workers AI pricing page.
 */
export const clef = {
	clef: { input: 0.24 },
	"clef-flash": { input: 0.09 },
};

export type ClefModel = keyof typeof clef;

/**
 * Cloudflare Containers, where the engine runs. Billed per 10 ms while an instance is up:
 * memory for as long as it runs, CPU only while it is busy.
 * Source: developers.cloudflare.com/containers/pricing, checked 2026-09-30.
 */
export const cloudflareContainers = {
	usdPerGibSecond: 0.0000025,
	usdPerVcpuSecond: 0.00002,
	/** Instance types we might run the engine on. */
	instances: {
		lite: { vcpu: 1 / 16, memoryGib: 0.25 },
		basic: { vcpu: 1 / 4, memoryGib: 1 },
		"standard-1": { vcpu: 1 / 2, memoryGib: 4 },
	},
};

export type ContainerInstance = keyof typeof cloudflareContainers.instances;

/**
 * Reading a candidate's public LinkedIn profile. LinkedIn has no public profile API for
 * this, so it goes through a third-party data provider. Published prices run from about
 * $0.0025 (bulk datasets) to $0.10 (some Apify actors) per profile; most land at
 * $0.01–0.06. We take the middle of that band until we pick a provider.
 * Sources: socialcrawl.dev/blog/best-linkedin-data-apis-2026, apify.com, checked 2026-10-07.
 */
export const linkedin = {
	usdPerProfile: 0.02,
};

/**
 * GitHub's REST API is free: 5,000 requests an hour per authenticated token, far more
 * than screening needs.
 */
export const github = {
	usdPerRequest: 0,
};

/**
 * Fixed monthly bills, paid whatever the volume. The per-job estimate spreads them across
 * the jobs we run each month.
 */
export const monthly = {
	/**
	 * Hostinger KVM 8 VPS (8 vCPU, 32 GB) in Germany or France: LiveKit, the real-time
	 * agents, Temporal, WhatsApp. $25.99 on the 24-month promotion, $49.99 on renewal; we
	 * budget the renewal. Source: docs/research.md, checked 2026-09-30.
	 */
	vpsUsd: 49.99,
	/** Cloudflare Workers Paid plan, which Containers need. */
	cloudflareUsd: 5,
};

/**
 * Speech-to-text: Deepgram Nova-3, streaming, in USD per minute of audio we send it. It
 * transcribes 17 Arabic variants, Egyptian and Gulf among them. Arabic streams on the
 * multilingual model; published rates for it run from $0.0058 to $0.0092 a minute, so we
 * take the higher list price. Keyterm prompting, which helps it catch the English tech
 * terms candidates mix into Arabic, costs extra.
 * Sources: soniox.com/pricing/stt/soniox-vs-deepgram (Sept 2026), costbench.com,
 * happyrobot.ai/hub/deepgram-pricing, checked 2026-10-08. Confirm on deepgram.com/pricing.
 */
export const deepgram = {
	usdPerMinute: 0.0092,
	keytermUsdPerMinute: 0.0013,
};

/**
 * Text-to-speech: ElevenLabs, in USD per 1,000 characters of text it speaks. Both models
 * speak Arabic, and its voice library has Egyptian-accent voices.
 * - flash-v2-5: ~75 ms to first audio, for live conversation.
 * - multilingual-v2: richer voice, too slow for live turns.
 * Sources: developer.puter.com/tutorials/elevenlabs-api-pricing, llmreference.com,
 * checked 2026-10-08. Confirm on elevenlabs.io/pricing/api.
 */
export const elevenlabs = {
	"flash-v2-5": { usdPer1000Characters: 0.05 },
	"multilingual-v2": { usdPer1000Characters: 0.1 },
};

export type ElevenlabsModel = keyof typeof elevenlabs;

/**
 * Cloudflare R2, where interview recordings live: USD per GB stored per month.
 * Source: developers.cloudflare.com/r2/pricing (standard storage).
 */
export const r2 = {
	usdPerGbMonth: 0.015,
};
