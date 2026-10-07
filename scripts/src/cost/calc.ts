// The arithmetic behind every stage. A stage is a list of line items; each helper below
// turns one kind of spend (a model call, a per-use fee, container time) into a line item
// costing the expected USD for ONE candidate. Stages only declare inputs; all the maths
// lives here, so a formula is written once and reads the same for every stage.

import {
	batchMultiplier,
	type ClaudeModel,
	type ContainerInstance,
	claude,
	cloudflareContainers,
	currency,
} from "@/cost/rates";

export type LineItem = {
	name: string;
	// One sentence on what this spend is for.
	why: string;
	// What went into the number, for the report.
	detail: string;
	// Expected cost for one candidate, in USD.
	usd: number;
};

export type Pricing = {
	// The share of our price we keep after paying vendors: 0.7 means the cost is 30% of
	// the price.
	grossMargin: number;
	// Round the price up to a multiple of this many EGP, so it reads as a clean number.
	roundUpToEgp: number;
};

export type Stage = {
	name: string;
	items: LineItem[];
	pricing: Pricing;
};

const MILLION = 1_000_000;

// One Claude call, made `share` times per candidate on average.
//
// Tokens are split by how they are billed:
// - cachedPrefixTokens: the part of the prompt that is identical for every candidate of a
//   job (instructions, job description, rubric). The first candidate writes it to the
//   cache; the next ones read it at a tenth of the price. `candidatesPerCacheWrite` says
//   how many candidates share one write before the cache expires.
// - inputTokens: the part that is different for each candidate (CV, profiles, code).
// - outputTokens: the answer we keep (a scorecard, a summary).
// - thinkingTokens: the model's reasoning before it answers; billed as output.
//
// cost per call = (written × cacheWrite + read × cacheRead + input × input
//                  + (output + thinking) × output) / 1,000,000
//                 × 0.5 when sent through the Batch API
//                 × (1 + retryOverhead) for calls we have to repeat
// expected cost per candidate = cost per call × share
export function llm(call: {
	name: string;
	why: string;
	model: ClaudeModel;
	cachedPrefixTokens: number;
	candidatesPerCacheWrite: number;
	inputTokens: number;
	outputTokens: number;
	thinkingTokens: number;
	batch: boolean;
	retryOverhead: number;
	share: number;
}): LineItem {
	const price = claude[call.model];
	const writtenTokens = call.cachedPrefixTokens / call.candidatesPerCacheWrite;
	const readTokens = call.cachedPrefixTokens - writtenTokens;
	const listUsd =
		(writtenTokens * price.cacheWrite +
			readTokens * price.cacheRead +
			call.inputTokens * price.input +
			(call.outputTokens + call.thinkingTokens) * price.output) /
		MILLION;
	const discount = call.batch ? batchMultiplier : 1;
	const usdPerCall = listUsd * discount * (1 + call.retryOverhead);

	const parts = [
		call.model,
		`${kilo(call.cachedPrefixTokens)} cached + ${kilo(call.inputTokens)} in`,
		`${kilo(call.outputTokens)} out + ${kilo(call.thinkingTokens)} thinking`,
	];
	if (call.batch) parts.push("batch");
	if (call.share !== 1) parts.push(`× ${call.share}`);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		usd: usdPerCall * call.share,
	};
}

// A fixed fee per use (a data lookup, an API call), paid `share` times per candidate.
export function fee(item: {
	name: string;
	why: string;
	usdPerUse: number;
	share: number;
}): LineItem {
	return {
		name: item.name,
		why: item.why,
		detail: `$${item.usdPerUse} per use × ${item.share}`,
		usd: item.usdPerUse * item.share,
	};
}

// Time the engine's container spends on one candidate. Memory is billed for every second
// the work keeps the container up; CPU only for the `busyShare` of that time it computes
// (most of it is waiting on Claude and other APIs).
export function container(item: {
	name: string;
	why: string;
	instance: ContainerInstance;
	seconds: number;
	busyShare: number;
}): LineItem {
	const size = cloudflareContainers.instances[item.instance];
	const memoryUsd = item.seconds * size.memoryGib * cloudflareContainers.usdPerGibSecond;
	const cpuUsd = item.seconds * item.busyShare * size.vcpu * cloudflareContainers.usdPerVcpuSecond;
	return {
		name: item.name,
		why: item.why,
		detail: `${item.instance} · ${item.seconds} s, busy ${item.busyShare * 100}%`,
		usd: memoryUsd + cpuUsd,
	};
}

// What one USD costs us in EGP: the exchange rate plus the bank's card surcharge.
export function toEgp(usd: number): number {
	return usd * currency.usdToEgp * (1 + currency.cardFxFee);
}

// The price that keeps `grossMargin` of it after paying `costEgp`, rounded up.
export function priceEgp({ costEgp, pricing }: { costEgp: number; pricing: Pricing }): number {
	const exact = costEgp / (1 - pricing.grossMargin);
	return Math.ceil(exact / pricing.roundUpToEgp) * pricing.roundUpToEgp;
}

function kilo(tokens: number): string {
	return `${(tokens / 1000).toFixed(1)}k`;
}
