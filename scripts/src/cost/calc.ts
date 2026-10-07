// The arithmetic behind every stage. A stage is a list of line items; each helper below
// turns one kind of spend (a Claude call or agent, a Clef request, a per-use fee, container
// time) into a line item
// costing the expected USD for ONE candidate. Stages only declare inputs; all the maths
// lives here, so a formula is written once and reads the same for every stage.

import {
	batchMultiplier,
	type ClaudeModel,
	type ClefModel,
	type ContainerInstance,
	claude,
	clef,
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

// A Claude agent working in a loop: each turn it calls one tool (list a folder, read a
// file), we run the tool and send back its result, and after `turns` such turns it writes
// its final answer.
//
// The API keeps no memory between turns, so every turn re-sends the whole conversation so
// far. Prompt caching makes that affordable: what an earlier turn already sent is read
// from the cache at a tenth of the price, and only the newest part (the last tool call and
// its result) is written to it, at 1.25× the input price. The cost therefore grows with
// the square of the number of turns: turn 15 re-reads everything turns 1–14 sent.
//
// turn 1:        write the prompt                           → model calls a tool
// turn n (≥ 2):  read everything before the previous turn,
//                write the previous tool call and its result → model calls a tool
// final turn:    same as turn n                             → model writes its answer
//
// cost = (written × cacheWrite + read × cacheRead + output × output) / 1,000,000
//        × (1 + retryOverhead)
// The Batch API does not fit here: we answer each tool call before the next turn starts.
export function agent(call: {
	name: string;
	why: string;
	model: ClaudeModel;
	// Instructions, tool definitions and the job: sent once, at the start.
	promptTokens: number;
	// Tool calls before the final answer.
	turns: number;
	// What the model writes each turn: a little thinking and one tool call.
	outputPerTurn: number;
	// What one tool returns: a file, a folder listing, a commit list.
	toolResultTokens: number;
	// The final answer, including the thinking before it.
	finalOutputTokens: number;
	retryOverhead: number;
}): LineItem {
	const price = claude[call.model];
	let context = 0;
	let written = 0;
	let read = 0;
	let output = 0;
	for (let turn = 1; turn <= call.turns + 1; turn++) {
		const newTokens = turn === 1 ? call.promptTokens : call.outputPerTurn + call.toolResultTokens;
		read += context;
		written += newTokens;
		context += newTokens;
		const isFinal = turn === call.turns + 1;
		output += isFinal ? call.finalOutputTokens : call.outputPerTurn;
	}
	const listUsd =
		(written * price.cacheWrite + read * price.cacheRead + output * price.output) / MILLION;

	return {
		name: call.name,
		why: call.why,
		detail: [
			call.model,
			`${call.turns} tool turns`,
			`${kilo(written)} written + ${kilo(read)} read from cache`,
			`${kilo(output)} out`,
		].join(" · "),
		usd: listUsd * (1 + call.retryOverhead),
	};
}

// One Clef request: a state (the text Clef judges) and the questions it answers about it.
// Clef bills input tokens only, so the answers are free.
//
// cost = (state + questions × tokensPerQuestion) × input price / 1,000,000
//        × (1 + retryOverhead)
export function decide(call: {
	name: string;
	why: string;
	model: ClefModel;
	stateTokens: number;
	questions: number;
	// One question with its answer options or scale, e.g. "Years of backend experience,
	// on a scale of 1 to 5, where 1 is …".
	tokensPerQuestion: number;
	retryOverhead: number;
}): LineItem {
	const inputTokens = call.stateTokens + call.questions * call.tokensPerQuestion;
	if (call.questions > CLEF_MAX_QUESTIONS)
		throw new Error(`${call.name}: Clef takes at most ${CLEF_MAX_QUESTIONS} questions per request`);
	if (inputTokens > CLEF_CONTEXT_TOKENS)
		throw new Error(
			`${call.name}: ${inputTokens} tokens exceed Clef's ${CLEF_CONTEXT_TOKENS}-token context`,
		);

	return {
		name: call.name,
		why: call.why,
		detail: `${call.model} · ${kilo(call.stateTokens)} state + ${call.questions} questions = ${kilo(inputTokens)} in`,
		usd: ((inputTokens * clef[call.model].input) / MILLION) * (1 + call.retryOverhead),
	};
}

const CLEF_MAX_QUESTIONS = 64;
const CLEF_CONTEXT_TOKENS = 64_000;

// A fixed fee per use (a data lookup, an API call), paid `usesPerCandidate` times.
export function fee(item: {
	name: string;
	why: string;
	usdPerUse: number;
	usesPerCandidate: number;
}): LineItem {
	return {
		name: item.name,
		why: item.why,
		detail: `$${item.usdPerUse} per use × ${item.usesPerCandidate}`,
		usd: item.usdPerUse * item.usesPerCandidate,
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
