/**
 * The arithmetic behind every stage and job. A stage is a list of line items; each helper
 * below turns one kind of spend (a Claude call or live conversation, a Clef request, a
 * per-unit fee, container time) into a line item costing the expected USD for ONE
 * candidate. Stages and the job only declare inputs; all the maths lives here, in the math
 * module's whole numbers (cost/units.ts), so a formula is written once and reads the same
 * everywhere.
 */

import { count, type Egp, type EgpQ, egp, fraction, Q } from "@xhire/common";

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
import {
	type Candidates,
	candidates as candidatesOf,
	type Hours,
	hours,
	hundredths,
	tokens,
	type Usd,
	usd,
} from "@/cost/units";

export type LineItem = {
	name: string;
	/** One sentence on what this spend is for. */
	why: string;
	/** What went into the number, for the simulator. */
	detail: string;
	/** Expected cost for one candidate. */
	usd: Usd;
};

/**
 * How a stage's price is rounded. The gross margin is not part of it: the simulator prices
 * every stage at each of job.ts's `grossMargins`.
 */
export type Pricing = {
	/** Round the price up to a multiple of this many EGP, so it reads as a clean number. */
	roundUpTo: number;
};

export type Stage = {
	name: string;
	items: LineItem[];
	pricing: Pricing;
};

/** The tokens a model's price is quoted for. */
const MILLION_TOKENS = tokens(1_000_000);

/** All of an amount, as a multiplier. */
const WHOLE = fraction(1);

/** The minutes in an hour. */
const MINUTES_PER_HOUR = count(60);

/**
 * What a list of tokens-times-rates comes to: their sum, over the million tokens the rates are for.
 *   usd(3).times(tokens(2_000)) + usd(15).times(tokens(1_000)) → (6,000 + 15,000) / 1,000,000 = $0.021
 */
function perMillionTokens(spend: readonly Q<"usd">[]): Q<"usd"> {
	return Q.sum(usd.zero, ...spend).over(MILLION_TOKENS);
}

/**
 * An amount with the calls we have to repeat added on.
 *   $0.10 at an overhead of 0.05 → $0.105
 */
function withRetries(amount: Q<"usd">, overhead: number): Q<"usd"> {
	return amount.times(WHOLE.plus(fraction(overhead)));
}

/**
 * One Claude call, made `callsPerCandidate` times (once per repository, say).
 *
 * Tokens are split by how they are billed:
 * - cachedPrefixTokens: the part of the prompt that is identical for every candidate of a
 *   job (instructions, job description, rubric). The first candidate writes it to the
 *   cache; the next ones read it at a tenth of the price. `candidatesPerCacheWrite` says
 *   how many candidates share one write before the cache expires.
 * - inputTokens: the part that is different for each candidate (CV, profiles, code).
 * - outputTokens: the answer we keep (a scorecard, a summary).
 * - thinkingTokens: the model's reasoning before it answers; billed as output.
 *
 * cost per call = (written × cacheWrite + read × cacheRead + input × input
 *                  + (output + thinking) × output) / 1,000,000
 *                 × 0.5 when sent through the Batch API
 *                 × (1 + retryOverhead) for calls we have to repeat
 * cost per candidate = cost per call × callsPerCandidate
 */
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

	/** Each candidate's part of the one cache write, and what they read: 9,000 over 3 → 3,000 and 6,000. */
	const prefixTokens = tokens(call.cachedPrefixTokens);
	const writtenTokens = prefixTokens.over(count(call.candidatesPerCacheWrite));
	const readTokens = prefixTokens.minus(writtenTokens);

	/** Each kind of token at its own rate, thinking billed as output. */
	const listUsd = perMillionTokens([
		usd(price.cacheWrite).times(writtenTokens),
		usd(price.cacheRead).times(readTokens),
		usd(price.input).times(tokens(call.inputTokens)),
		usd(price.output).times(tokens(call.outputTokens).plus(tokens(call.thinkingTokens))),
	]);
	const discount = fraction(call.batch ? batchMultiplier : 1);
	const usdPerCall = withRetries(listUsd.times(discount), call.retryOverhead);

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
		usd: usdPerCall.times(count(call.callsPerCandidate)).units,
	};
}

/**
 * A live conversation with Claude: the candidate speaks, Claude answers, `turns` times.
 *
 * The API keeps no memory between turns, so every turn re-sends the whole conversation so
 * far. Prompt caching makes that affordable: what earlier turns sent is read from the
 * cache at a tenth of the price, and only the newest part (Claude's last answer and the
 * candidate's reply to it) is written to the cache, at 1.25× the input price. The cost
 * therefore grows with the square of the number of turns: turn 50 re-reads turns 1–49.
 *
 * turn 1:        write the prompt and what the candidate said  → Claude answers
 * turn n (≥ 2):  read everything before the previous turn,
 *                write Claude's last answer and the candidate's reply → Claude answers
 *
 * cost = (written × cacheWrite + read × cacheRead + (answers + thinking) × output)
 *        / 1,000,000 × (1 + retryOverhead)
 * Thinking is not sent back on later turns, so it is billed once, as output.
 * The Batch API does not fit here: the candidate is waiting for each answer.
 */
export function conversation(call: {
	name: string;
	why: string;
	model: ClaudeModel;
	/** Who Claude is, the job, the candidate, the interview plan: sent once, at the start. */
	promptTokens: number;
	turns: number;
	/** What the candidate says each turn, as transcribed. */
	candidateTokensPerTurn: number;
	/** What Claude says back each turn. */
	answerTokensPerTurn: number;
	thinkingTokensPerTurn: number;
	retryOverhead: number;
}): LineItem {
	const price = claude[call.model];
	let context = tokens.zero;
	let written = tokens.zero;
	let read = tokens.zero;
	for (let turn = 1; turn <= call.turns; turn++) {
		const before = turn === 1 ? call.promptTokens : call.answerTokensPerTurn;
		const newTokens = tokens(before).plus(tokens(call.candidateTokensPerTurn));
		read = read.plus(context);
		written = written.plus(newTokens);
		context = context.plus(newTokens);
	}
	const output = tokens(call.answerTokensPerTurn)
		.plus(tokens(call.thinkingTokensPerTurn))
		.times(count(call.turns));
	const listUsd = perMillionTokens([
		usd(price.cacheWrite).times(written),
		usd(price.cacheRead).times(read),
		usd(price.output).times(output),
	]);

	return {
		name: call.name,
		why: call.why,
		detail: [
			call.model,
			`${call.turns} turns`,
			`${kilo(written.toNumber())} written + ${kilo(read.toNumber())} read from cache`,
			`${kilo(output.toNumber())} out`,
		].join(" · "),
		usd: withRetries(listUsd, call.retryOverhead).units,
	};
}

/**
 * One Clef request, made `requestsPerCandidate` times: a state (the text Clef judges) and
 * the questions it answers about it. Clef bills input tokens only, so the answers are free.
 *
 * cost per request = (state + questions × tokensPerQuestion) × input price / 1,000,000
 *                    × (1 + retryOverhead)
 * cost per candidate = cost per request × requestsPerCandidate
 */
export function decide(call: {
	name: string;
	why: string;
	model: ClefModel;
	stateTokens: number;
	questions: number;
	/**
	 * One question with its answer options or scale, e.g. "Years of backend experience,
	 * on a scale of 1 to 5, where 1 is …".
	 */
	tokensPerQuestion: number;
	retryOverhead: number;
	requestsPerCandidate: number;
}): LineItem {
	const inputTokens = tokens(call.stateTokens).plus(
		tokens(call.tokensPerQuestion).times(count(call.questions)),
	);
	const inputKilo = kilo(inputTokens.toNumber());
	if (call.questions > CLEF_MAX_QUESTIONS)
		throw new Error(`${call.name}: Clef takes at most ${CLEF_MAX_QUESTIONS} questions per request`);
	if (inputTokens.gt(CLEF_CONTEXT_TOKENS))
		throw new Error(
			`${call.name}: ${inputTokens.toString()} tokens exceed Clef's ${CLEF_CONTEXT_TOKENS.toString()}-token context`,
		);

	const parts = [
		call.model,
		`${kilo(call.stateTokens)} state + ${call.questions} questions = ${inputKilo} in`,
	];
	if (call.requestsPerCandidate !== 1) parts.push(`× ${times(call.requestsPerCandidate)}`);
	const listUsd = perMillionTokens([usd(clef[call.model].input).times(inputTokens)]);
	const usdPerRequest = withRetries(listUsd, call.retryOverhead);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		usd: usdPerRequest.times(count(call.requestsPerCandidate)).units,
	};
}

/** The most questions one Clef request takes. */
const CLEF_MAX_QUESTIONS = 64;

/** The most tokens one Clef request holds. */
const CLEF_CONTEXT_TOKENS = tokens(64_000);

/**
 * A fixed price per unit (a profile, a request, a minute of audio), paid for
 * `usesPerCandidate` units.
 */
export function fee(item: {
	name: string;
	why: string;
	usdPerUse: number;
	/** What one use is, for the simulator: "profile", "minute". */
	unit: string;
	usesPerCandidate: number;
}): LineItem {
	return {
		name: item.name,
		why: item.why,
		detail: `$${times(item.usdPerUse, 5)} per ${item.unit} × ${times(item.usesPerCandidate)}`,
		usd: usd(item.usdPerUse).times(count(item.usesPerCandidate)).units,
	};
}

/**
 * Time the engine's container spends on one candidate. Memory is billed for every second
 * the work keeps the container up; CPU only for the `busyShare` of that time it computes
 * (most of it is waiting on Claude and other APIs).
 */
export function container(item: {
	name: string;
	why: string;
	instance: ContainerInstance;
	seconds: number;
	busyShare: number;
}): LineItem {
	const size = cloudflareContainers.instances[item.instance];

	/** The usage first, as a rate per second is too small to multiply by a share: 120 s × 0.25 GiB → 30. */
	const seconds = count(item.seconds);
	const gibSeconds = seconds.times(count(size.memoryGib));
	const vcpuSeconds = seconds.times(fraction(item.busyShare)).times(count(size.vcpu));
	const memoryUsd = usd(cloudflareContainers.usdPerGibSecond).times(gibSeconds);
	const cpuUsd = usd(cloudflareContainers.usdPerVcpuSecond).times(vcpuSeconds);

	const busyPercent = fraction(item.busyShare).times(count(100)).toNumber();
	return {
		name: item.name,
		why: item.why,
		detail: `${item.instance} · ${item.seconds} s, busy ${busyPercent}%`,
		usd: memoryUsd.plus(cpuUsd).units,
	};
}

/**
 * What an amount of USD costs us in EGP: the exchange rate plus the bank's card surcharge.
 *   $1 at 53 EGP and a 5% surcharge → 1 × 53 × 1.05 = 55.65 EGP
 */
export function toEgp(amount: Usd): Egp {
	const surcharged = WHOLE.plus(fraction(currency.cardFxFee));
	const perDollar = egp(currency.usdToEgp).times(surcharged);
	return perDollar.times(usd.of(amount)).units;
}

/**
 * The price that keeps `grossMargin` of it after paying `cost`, rounded up. The gross
 * margin is the share of our price we keep after paying vendors: 0.7 means the cost is
 * 30% of the price.
 *
 *   80.41 EGP at 0.63, in steps of 5 → 80.41 / (0.37 × 5) = 43.46… → 44 steps → 220 EGP
 */
export function priceAtMargin({
	cost,
	grossMargin,
	pricing,
}: {
	cost: Egp;
	grossMargin: number;
	pricing: Pricing;
}): Egp {
	const kept = WHOLE.minus(fraction(grossMargin));
	const step = count(pricing.roundUpTo);
	const steps = egp.of(cost).div(kept.times(step)).roundUp();
	return steps.times(step).units;
}

/**
 * The whole-percent gross margin that prices `stage` at `price` per candidate, or as close
 * under it as whole percents and rounding allow; never below 0, for a price under cost. The
 * simulator opens on today's prices this way, since its sliders set margins, which it holds as
 * plain shares.
 *
 *   a stage costing 80.41 EGP at 22,000 piastres → 80.41 / 220 = 0.3655…, up to 0.37 → 1 − 0.37 = 0.63
 */
export function marginFor({ stage, price }: { stage: Stage; price: EgpQ }): number {
	const costShare = egp.of(stageCost(stage)).div(price).to(hundredths).roundUp();
	return Q.max(hundredths.zero, hundredths(1).minus(costShare)).toNumber();
}

/** A stage's cost per candidate. */
export function stageCost(stage: Stage): Egp {
	const items = stage.items.map((item) => usd.of(item.usd));
	return toEgp(Q.sum(usd.zero, ...items).units);
}

/** What we charge per candidate for a stage at `grossMargin`. */
export function stagePrice({ stage, grossMargin }: { stage: Stage; grossMargin: number }): Egp {
	return priceAtMargin({ cost: stageCost(stage), grossMargin, pricing: stage.pricing });
}

/**
 * The stages a job's applicants go through, each with the share of applicants who reach
 * it (every applicant is analyzed: 1, the shortlist is assessed: 0.2) and the word for
 * those candidates in the simulator ("Analyzed", "Assessed").
 */
export type Funnel = { stage: Stage; share: number; reached: string }[];

export type JobEconomics = {
	applicants: number;
	stages: {
		name: string;
		reached: string;
		candidates: Candidates;
		grossMargin: number;
		costPerCandidate: Egp;
		pricePerCandidate: Egp;
		cost: Egp;
		revenue: Egp;
	}[];
	overhead: Egp;
	cost: Egp;
	revenue: Egp;
	profit: Egp;
	/** Profit as a share of revenue, to the whole percent: a little under the gross margins, after overhead. */
	margin: number;
};

/** One stage of a job: its candidates, margin, price and totals. */
export type JobStage = JobEconomics["stages"][number];

/**
 * One job with `applicants` applicants, in EGP, each stage priced at its own gross margin
 * (`grossMargins`, one per funnel stage, in the funnel's order):
 *
 * candidates at a stage = applicants × the stage's share
 * stage cost            = candidates × the stage's cost per candidate
 * stage revenue         = candidates × the stage's price per candidate at its margin
 * overhead              = fixed monthly bills ÷ jobs per month
 * profit                = revenue − stage costs − overhead
 * margin                = profit ÷ revenue
 */
export function jobEconomics({
	applicants,
	funnel,
	jobsPerMonth,
	grossMargins,
}: {
	applicants: number;
	funnel: Funnel;
	jobsPerMonth: number;
	grossMargins: number[];
}): JobEconomics {
	const stages = funnel.map(({ stage, share, reached }, index) => {
		const grossMargin = grossMargins.at(index);
		if (grossMargin === undefined) throw new Error(`${stage.name} has no gross margin`);
		const reaching = candidatesOf(applicants).times(fraction(share));
		const costPerCandidate = stageCost(stage);
		const pricePerCandidate = stagePrice({ stage, grossMargin });
		return {
			name: stage.name,
			reached,
			candidates: reaching.units,
			grossMargin,
			costPerCandidate,
			pricePerCandidate,
			cost: egp.of(costPerCandidate).times(reaching).units,
			revenue: egp.of(pricePerCandidate).times(reaching).units,
		};
	});

	/** The fixed monthly bills, split across the month's jobs. */
	const bills = usd(monthly.vpsUsd).plus(usd(monthly.cloudflareUsd)).units;
	const overhead = egp.of(toEgp(bills)).over(count(jobsPerMonth));

	/** The stages' totals, with the overhead on the costs. */
	const stageCosts = stages.map((stage) => egp.of(stage.cost));
	const stageRevenues = stages.map((stage) => egp.of(stage.revenue));
	const cost = Q.sum(overhead, ...stageCosts);
	const revenue = Q.sum(egp.zero, ...stageRevenues);
	const profit = revenue.minus(cost);

	return {
		applicants,
		stages,
		overhead: overhead.units,
		cost: cost.units,
		revenue: revenue.units,
		profit: profit.units,
		margin: marginOf({ profit, revenue }),
	};
}

/**
 * Profit as a share of revenue, to the whole percent; none for no revenue.
 *   4,000 of 5,000 EGP → 0.8
 */
function marginOf({ profit, revenue }: { profit: Q<"egp">; revenue: Q<"egp"> }): number {
	if (revenue.isZero()) return 0;
	return profit.div(revenue).to(hundredths).roundNearest().toNumber();
}

/** A number with at most `decimals` decimals, trailing zeros dropped: 0.75, 10.65. */
function times(count: number, decimals = 2): string {
	return String(Number(count.toFixed(decimals)));
}

/** One piece of hiring work a company's people would do without us. */
export type Task = {
	name: string;
	who: "recruiter" | "senior";
	/** Minutes per candidate it applies to. */
	minutes: number;
	/** The share of a job's applicants it applies to. */
	share: number;
	/** Done by each senior in the interview, not once. */
	perInterviewer: boolean;
};

export type CompanySavings = {
	recruiterHours: Hours;
	seniorHours: Hours;
	saved: Egp;
};

/**
 * What a company saves on one job with `applicants` applicants, `interviewers` seniors in
 * each interview:
 *
 * hours for a task = minutes × applicants × share (× interviewers if per interviewer) ÷ 60
 * hourly cost      = monthly salary × employer cost multiplier ÷ working hours a month
 * saved            = recruiter hours × recruiter's hourly cost
 *                    + senior hours × senior's hourly cost
 */
export function companySavings({
	applicants,
	interviewers,
	tasks,
	people,
	employment,
}: {
	applicants: number;
	interviewers: number;
	tasks: Task[];
	people: Record<Task["who"], { monthlySalary: number }>;
	employment: { employerCostMultiplier: number; workingHoursPerMonth: number };
}): CompanySavings {
	/** 30 minutes × 100 applicants × a share of 0.5 → 1,500 minutes → 25 hours. */
	const hoursFor = (who: Task["who"]) => {
		const minutes = tasks
			.filter((task) => task.who === who)
			.map((task) =>
				count(task.minutes)
					.times(count(applicants))
					.times(fraction(task.share))
					.times(count(task.perInterviewer ? interviewers : 1)),
			);
		return Q.sum(count.zero, ...minutes)
			.div(MINUTES_PER_HOUR)
			.to(hours)
			.roundNearest();
	};

	/** 20,000 EGP a month × 1.2 / 176 working hours → 136.36 EGP an hour. */
	const hourly = (who: Task["who"]) =>
		egp(people[who].monthlySalary)
			.times(hundredths(employment.employerCostMultiplier))
			.over(hours(employment.workingHoursPerMonth));

	const recruiterHours = hoursFor("recruiter");
	const seniorHours = hoursFor("senior");
	const recruiterCost = hourly("recruiter").times(recruiterHours);
	const seniorCost = hourly("senior").times(seniorHours);
	return {
		recruiterHours: recruiterHours.units,
		seniorHours: seniorHours.units,
		saved: recruiterCost.plus(seniorCost).units,
	};
}

function kilo(amount: number): string {
	return `${(amount / 1000).toFixed(1)}k`;
}
