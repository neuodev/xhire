import { BATCH_MULTIPLIER, pricesFor } from "@xhire/common";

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
	 * budget the renewal. Checked 2026-09-30.
	 */
	vpsUsd: 49.99,
	/** Cloudflare Workers Paid plan, which Containers need. */
	cloudflareUsd: 5,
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

/**
 * Cloudflare R2, where interview recordings live: USD per GB stored per month.
 * Source: developers.cloudflare.com/r2/pricing (standard storage).
 */
export const r2 = {
	usdPerGbMonth: 0.015,
};
