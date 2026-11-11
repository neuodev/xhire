import { type LlmModel, MODELS, type SttModel, type TtsModel } from "@xhire/common";

import { formatUsd, formatWhole } from "@/components/dev/pricing/format";
import {
	type SpeechModel,
	type SpeechRates,
	speechRateByModel,
	type TokenPrices,
	ttsPriceByModel,
} from "@/cost/rates";

/**
 * Each voice model's prices as they show under its select, a row each: what a price is for, and
 * the price, in USD. They come from @xhire/common's price list for the pipeline's models and from
 * rates.ts for the speech-to-speech ones, the same figures the simulator costs the calls with.
 *
 *   google/gemini-3.8-flash-tts → Per M tokens            $0.50 in · $9.00 out
 *                                 From 2027-01-01         $1.00 in · $18.00 out
 *                                 Per 1,000 characters    ≈ $0.0337
 */

/** One row of a model's prices: what it is for, in grey, and the price. */
export type PriceRow = { label: string; value: string };

/**
 * A model's token rates, as the price list holds them, in USD per million. Its field names are
 * the price list's own (@xhire/common, pricing.ts).
 */
type Rates = { input: number; output: number; cacheWrite: number; cacheRead: number };

/** How a model in the price list bills (pricing.ts, Pricing), in the price list's own field names. */
type Billing =
	| { bills: "tokens"; tiers: readonly { over: number; rates: Rates }[] }
	| { bills: "audio"; perMinute: number }
	| {
			bills: "audio-tokens";
			tokens: { input: number; output: number };
			perMinute: { audio: number; text: number };
	  }
	| { bills: "characters"; per1k: number };

/** A model in the price list: how it bills, and a price already announced, from a date. */
type Listed = { pricing: Billing; next?: { from: number; pricing: Billing } };

/** Lists a speech-to-text model's prices. */
export function listSttPrices(model: SttModel): PriceRow[] {
	return listListedPrices(MODELS[model]);
}

/** Lists a pipeline LLM's prices: a Claude's, or OpenAI's gpt-6-luna's. */
export function listLlmPrices(model: LlmModel): PriceRow[] {
	return listListedPrices(MODELS[model]);
}

/**
 * Lists a text-to-speech model's prices, then, for a model billing tokens, what 1,000 characters
 * spoken come to as we estimate it (rates.ts, ttsPriceByModel); one billing characters already says
 * so.
 *
 *   google/gemini-3.8-flash-tts → …, { "Per 1,000 characters", "≈ $0.033712" }
 *   elevenlabs/eleven-v4-turbo  → [{ "Per 1,000 characters", "$0.04" }]
 */
export function listTtsPrices(model: TtsModel): PriceRow[] {
	const listed: Listed = MODELS[model];
	if (listed.pricing.bills === "characters") return listListedPrices(listed);
	const perThousand = formatUsd(ttsPriceByModel[model]);
	return [
		...listListedPrices(listed),
		{ label: "Per 1,000 characters", value: `≈ ${perThousand}` },
	];
}

/**
 * Lists a speech-to-speech model's prices, by how it bills:
 *
 *   gpt-live-1        → Per minute          $0.05, billed per second
 *                       Backend model       billed apart, when a tool runs
 *   gpt-realtime-2.1  → Text, per M tokens  $4.00 in · $0.40 cached · $24.00 out
 *                       Audio, per M tokens $32.00 in · $0.40 cached · $64.00 out
 *                       Audio a minute      600 tokens heard · 1,200 spoken
 *                       Thinking a turn     100 tokens, billed as text out
 */
export function listSpeechPrices(model: SpeechModel): PriceRow[] {
	const rates = speechRateByModel[model];
	if (rates.bills === "minutes")
		return [
			{ label: "Per minute", value: `${formatUsd(rates.price)}, billed per second` },
			{ label: "Backend model", value: "billed apart, when a tool runs" },
		];
	return listSpeechTokenPrices(rates);
}

/** Lists a speech-to-speech model billed in tokens (see listSpeechPrices). */
function listSpeechTokenPrices(rates: Extract<SpeechRates, { bills: "tokens" }>): PriceRow[] {
	const heard = formatWhole(rates.heard);
	const spoken = formatWhole(rates.spoken);
	return [
		{ label: "Text, per M tokens", value: describeTokenPrices(rates.text) },
		{ label: "Audio, per M tokens", value: describeTokenPrices(rates.audio) },
		{ label: "Audio a minute", value: `${heard} tokens heard · ${spoken} spoken` },
		...listThinking(rates.thinking),
		...listRaise(rates.raised),
	];
}

/**
 * Lists that a model's prices are a raise already announced, and from when; nothing for one
 * priced as it is today.
 *   2027-01-01 → [{ "Price", "Google's from 2027-01-01, double today's" }]
 */
function listRaise(raised: number | undefined): PriceRow[] {
	if (raised === undefined) return [];
	return [{ label: "Price", value: `Google's from ${formatDay(raised)}, double today's` }];
}

/** Formats a moment's day, UTC, as ISO writes it: 2027-01-01. */
function formatDay(at: number): string {
	return new Date(at).toISOString().slice(0, DATE_LENGTH);
}

/** The characters of an ISO date: "2027-01-01". */
const DATE_LENGTH = 10;

/**
 * Describes one kind of token's prices; "no cache" when what is sent again costs as much as new.
 *
 *   { input: 32, cached: 0.4, output: 64 } → "$32.00 in · $0.40 cached · $64.00 out"
 *   { input: 6, cached: 6, output: 24 }    → "$6.00 in · $24.00 out, no cache"
 */
function describeTokenPrices(prices: TokenPrices): string {
	const input = `${formatUsd(prices.input)} in`;
	const output = `${formatUsd(prices.output)} out`;
	if (prices.cached === prices.input) return `${input} · ${output}, no cache`;
	return `${input} · ${formatUsd(prices.cached)} cached · ${output}`;
}

/** Lists what a model thinks each turn, or nothing for one that does not. */
function listThinking(tokens: number): PriceRow[] {
	if (tokens === 0) return [];
	return [{ label: "Thinking a turn", value: `${formatWhole(tokens)} tokens, billed as text out` }];
}

/** Lists a price-list model's rows: how it bills, then its announced price with the day it starts. */
function listListedPrices(listed: Listed): PriceRow[] {
	return [...listBilling(listed.pricing), ...listNextPrices(listed.next)];
}

/**
 * Lists a price already announced, its rows labelled with the day it starts (UTC):
 *   { from: 2027-01-01, … } → [{ "From 2027-01-01", "$1.00 in · $18.00 out" }]
 *   with a per-minute row too → …, { "Per minute, from 2027-01-01", "$0.018" }
 */
function listNextPrices(next: Listed["next"]): PriceRow[] {
	if (next === undefined) return [];
	const day = formatDay(next.from);
	return listBilling(next.pricing).map((row) => ({
		label: labelFromDay({ label: row.label, day }),
		value: row.value,
	}));
}

/**
 * Labels a row for the price announced from `day`: "From …" in place of the per-M-tokens one,
 * which every token price has, and the day after any other.
 *   "Per M tokens", 2027-01-01 → "From 2027-01-01"
 *   "Per minute", 2027-01-01   → "Per minute, from 2027-01-01"
 */
function labelFromDay({ label, day }: { label: string; day: string }): string {
	if (label === PER_MILLION) return `From ${day}`;
	return `${label}, from ${day}`;
}

/** The label of a row of prices per million tokens. */
const PER_MILLION = "Per M tokens";

/**
 * Lists how a model bills, as rows:
 *
 *   tokens        a row per tier: "Per M tokens" for the first, "Over 100,000 prompt" after it
 *   audio         "Per minute"            $0.0065
 *   audio-tokens  "Per M tokens"          $3.50 in · $21.00 out
 *                 "Per minute"            $0.005 + $0.004 = $0.009
 *   characters    "Per 1,000 characters"  $0.04
 */
function listBilling(billing: Billing): PriceRow[] {
	if (billing.bills === "tokens") return billing.tiers.map(buildTierRow);
	if (billing.bills === "audio")
		return [{ label: "Per minute", value: formatUsd(billing.perMinute) }];
	if (billing.bills === "characters")
		return [{ label: "Per 1,000 characters", value: formatUsd(billing.per1k) }];
	const audio = formatUsd(billing.perMinute.audio);
	const text = formatUsd(billing.perMinute.text);
	const perMinute = formatUsd(billing.perMinute.audio + billing.perMinute.text);
	return [
		{
			label: PER_MILLION,
			value: `${formatUsd(billing.tokens.input)} in · ${formatUsd(billing.tokens.output)} out`,
		},
		{ label: "Per minute", value: `${audio} + ${text} = ${perMinute}` },
	];
}

/** Builds one tier's row of rates, labelled with where it starts unless it is the first. */
function buildTierRow(tier: { over: number; rates: Rates }): PriceRow {
	if (tier.over === 0) return { label: PER_MILLION, value: describeRates(tier.rates) };
	return { label: `Over ${formatWhole(tier.over)} prompt`, value: describeRates(tier.rates) };
}

/**
 * Describes the rates a model bills, the ones it does not (0) left out:
 *   Sonnet          → "$2.00 in · $10.00 out · $2.50 cache write · $0.10 cache read"
 *   Gemini 3.8 TTS  → "$0.50 in · $9.00 out"
 */
function describeRates(rates: Rates): string {
	const labelled = [
		{ label: "in", usd: rates.input },
		{ label: "out", usd: rates.output },
		{ label: "cache write", usd: rates.cacheWrite },
		{ label: "cache read", usd: rates.cacheRead },
	];
	return labelled
		.filter((rate) => rate.usd > 0)
		.map((rate) => `${formatUsd(rate.usd)} ${rate.label}`)
		.join(" · ");
}
