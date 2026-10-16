import { BATCH_MULTIPLIER, MODELS } from "@xhire/common";

/**
 * Vendor prices and the exchange rate: the only numbers here that come from outside. The
 * models' prices come from @xhire/common's price list, which the engine records real costs
 * with, so an estimate and a bill use the same figures.
 *
 * Every price is in US dollars, as the vendor bills it. The report converts to Egyptian
 * pounds at the very end. Re-check each `source` before relying on a figure: vendor
 * prices move fast. A price marked `assumed` was not published; it is our best guess.
 */

import type { SttModel, TtsModel } from "@xhire/common";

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
 * Claude models, in USD per million tokens (MTok), from the price list the engine records
 * real costs with (@xhire/common, MODELS), where their sources are. The Batch API (`batch:
 * true` on a call) halves every rate, in exchange for results arriving within minutes to hours
 * instead of seconds.
 */
export const claude = {
	"claude-haiku-5-5": MODELS["claude-haiku-5-5"].prices,
	"claude-sonnet-5-5": MODELS["claude-sonnet-5-5"].prices,
	"claude-opus-5-5": MODELS["claude-opus-5-5"].prices,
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
	clef: MODELS.clef.prices,
	"clef-flash": MODELS["clef-flash"].prices,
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
 * Speech-to-text, one rate per STT_MODELS id in @xhire/common, in USD per minute of audio we
 * send it. It listens to the candidate's track for the whole call, silences included.
 * - speechmatics/enhanced: real-time, on the bilingual Arabic-English pack (no surcharge
 *   listed). $0.80 an hour: $0.80 / 60 ≈ $0.0133 a minute. Letting Speechmatics train on our
 *   audio would take 33% off ($0.54 an hour); we keep it off, its default.
 * Source: speechmatics.com/pricing, checked 2026-10-15.
 */
export const speechToText: Record<SttModel, { usdPerMinute: number }> = {
	"speechmatics/enhanced": { usdPerMinute: 0.8 / 60 },
};

/**
 * Text-to-speech, one rate per TTS_MODELS id in @xhire/common, in USD per 1,000 characters
 * of text it speaks.
 * - elevenlabs/eleven-v4-turbo: $0.04 on every plan; its $0.011 launch price ended on
 *   2026-10-12.
 * Source: elevenlabs.io/pricing/api, checked 2026-10-15.
 */
export const textToSpeech: Record<TtsModel, { usdPer1000Characters: number }> = {
	"elevenlabs/eleven-v4-turbo": { usdPer1000Characters: 0.04 },
};

/**
 * Cloudflare R2, where interview recordings live: USD per GB stored per month.
 * Source: developers.cloudflare.com/r2/pricing (standard storage).
 */
export const r2 = {
	usdPerGbMonth: 0.015,
};
