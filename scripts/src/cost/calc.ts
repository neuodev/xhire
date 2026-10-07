// The arithmetic behind every stage and job. A stage is a list of line items; each helper
// below turns one kind of spend (a Claude call, a Clef request, a per-use fee, container
// time) into a line item costing the expected USD for ONE candidate. Stages and the job
// only declare inputs; all the maths lives here, so a formula is written once and reads
// the same everywhere.

import {
	batchMultiplier,
	type ClaudeModel,
	type ClefModel,
	type ContainerInstance,
	claude,
	clef,
	cloudflareContainers,
	currency,
	monthly,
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

// One Claude call, made `callsPerCandidate` times (once per repository, say).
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
// cost per candidate = cost per call × callsPerCandidate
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
	callsPerCandidate: number;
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
	if (call.callsPerCandidate !== 1) parts.push(`× ${times(call.callsPerCandidate)}`);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		usd: usdPerCall * call.callsPerCandidate,
	};
}

// One Clef request, made `requestsPerCandidate` times: a state (the text Clef judges) and
// the questions it answers about it. Clef bills input tokens only, so the answers are free.
//
// cost per request = (state + questions × tokensPerQuestion) × input price / 1,000,000
//                    × (1 + retryOverhead)
// cost per candidate = cost per request × requestsPerCandidate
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
	requestsPerCandidate: number;
}): LineItem {
	const inputTokens = call.stateTokens + call.questions * call.tokensPerQuestion;
	if (call.questions > CLEF_MAX_QUESTIONS)
		throw new Error(`${call.name}: Clef takes at most ${CLEF_MAX_QUESTIONS} questions per request`);
	if (inputTokens > CLEF_CONTEXT_TOKENS)
		throw new Error(
			`${call.name}: ${inputTokens} tokens exceed Clef's ${CLEF_CONTEXT_TOKENS}-token context`,
		);

	const parts = [
		call.model,
		`${kilo(call.stateTokens)} state + ${call.questions} questions = ${kilo(inputTokens)} in`,
	];
	if (call.requestsPerCandidate !== 1) parts.push(`× ${times(call.requestsPerCandidate)}`);
	const usdPerRequest =
		((inputTokens * clef[call.model].input) / MILLION) * (1 + call.retryOverhead);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		usd: usdPerRequest * call.requestsPerCandidate,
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
		detail: `$${item.usdPerUse} per use × ${times(item.usesPerCandidate)}`,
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

// A stage's cost per candidate, in EGP.
export function stageCostEgp(stage: Stage): number {
	return toEgp(stage.items.reduce((sum, item) => sum + item.usd, 0));
}

// What we charge per candidate for a stage, in EGP.
export function stagePriceEgp(stage: Stage): number {
	return priceEgp({ costEgp: stageCostEgp(stage), pricing: stage.pricing });
}

// The stages a job's applicants go through, each with the share of applicants who reach
// it (every applicant is screened: 1, the shortlist is assessed: 0.2) and the word for
// those candidates in the report ("Screened", "Assessed").
export type Funnel = { stage: Stage; share: number; reached: string }[];

export type JobEconomics = {
	applicants: number;
	stages: {
		name: string;
		reached: string;
		candidates: number;
		costEgp: number;
		revenueEgp: number;
	}[];
	overheadEgp: number;
	costEgp: number;
	revenueEgp: number;
	profitEgp: number;
	// Profit as a share of revenue.
	margin: number;
};

// One job with `applicants` applicants, in EGP:
//
// candidates at a stage = applicants × the stage's share
// stage cost            = candidates × the stage's cost per candidate
// stage revenue         = candidates × the stage's price per candidate
// overhead              = fixed monthly bills ÷ jobs per month
// profit                = revenue − stage costs − overhead
// margin                = profit ÷ revenue
export function jobEconomics({
	applicants,
	funnel,
	jobsPerMonth,
}: {
	applicants: number;
	funnel: Funnel;
	jobsPerMonth: number;
}): JobEconomics {
	const stages = funnel.map(({ stage, share, reached }) => {
		const candidates = applicants * share;
		return {
			name: stage.name,
			reached,
			candidates,
			costEgp: candidates * stageCostEgp(stage),
			revenueEgp: candidates * stagePriceEgp(stage),
		};
	});
	const overheadEgp = toEgp(monthly.vpsUsd + monthly.cloudflareUsd) / jobsPerMonth;
	const costEgp = stages.reduce((sum, stage) => sum + stage.costEgp, overheadEgp);
	const revenueEgp = stages.reduce((sum, stage) => sum + stage.revenueEgp, 0);
	const profitEgp = revenueEgp - costEgp;
	return {
		applicants,
		stages,
		overheadEgp,
		costEgp,
		revenueEgp,
		profitEgp,
		margin: revenueEgp === 0 ? 0 : profitEgp / revenueEgp,
	};
}

// A count per candidate, at most two decimals: 0.75, 10.65.
function times(count: number): string {
	return String(Number(count.toFixed(2)));
}

function kilo(tokens: number): string {
	return `${(tokens / 1000).toFixed(1)}k`;
}
