// The arithmetic behind every stage and job. A stage is a list of line items; each helper
// below turns one kind of spend (a Claude call or live conversation, a Clef request, a
// per-unit fee, container time) into a line item costing the expected USD for ONE
// candidate. Stages and the job only declare inputs; all the maths lives here, so a
// formula is written once and reads the same everywhere.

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
	// What went into the number, for the simulator.
	detail: string;
	// Expected cost for one candidate, in USD.
	usd: number;
};

// How a stage's price is rounded. The gross margin is not part of it: the simulator prices
// every stage at each of job.ts's `grossMargins`.
export type Pricing = {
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

// A live conversation with Claude: the candidate speaks, Claude answers, `turns` times.
//
// The API keeps no memory between turns, so every turn re-sends the whole conversation so
// far. Prompt caching makes that affordable: what earlier turns sent is read from the
// cache at a tenth of the price, and only the newest part (Claude's last answer and the
// candidate's reply to it) is written to the cache, at 1.25× the input price. The cost
// therefore grows with the square of the number of turns: turn 50 re-reads turns 1–49.
//
// turn 1:        write the prompt and what the candidate said  → Claude answers
// turn n (≥ 2):  read everything before the previous turn,
//                write Claude's last answer and the candidate's reply → Claude answers
//
// cost = (written × cacheWrite + read × cacheRead + (answers + thinking) × output)
//        / 1,000,000 × (1 + retryOverhead)
// Thinking is not sent back on later turns, so it is billed once, as output.
// The Batch API does not fit here: the candidate is waiting for each answer.
export function conversation(call: {
	name: string;
	why: string;
	model: ClaudeModel;
	// Who Claude is, the job, the candidate, the interview plan: sent once, at the start.
	promptTokens: number;
	turns: number;
	// What the candidate says each turn, as transcribed.
	candidateTokensPerTurn: number;
	// What Claude says back each turn.
	answerTokensPerTurn: number;
	thinkingTokensPerTurn: number;
	retryOverhead: number;
}): LineItem {
	const price = claude[call.model];
	let context = 0;
	let written = 0;
	let read = 0;
	for (let turn = 1; turn <= call.turns; turn++) {
		const before = turn === 1 ? call.promptTokens : call.answerTokensPerTurn;
		const newTokens = before + call.candidateTokensPerTurn;
		read += context;
		written += newTokens;
		context += newTokens;
	}
	const output = call.turns * (call.answerTokensPerTurn + call.thinkingTokensPerTurn);
	const listUsd =
		(written * price.cacheWrite + read * price.cacheRead + output * price.output) / MILLION;

	return {
		name: call.name,
		why: call.why,
		detail: [
			call.model,
			`${call.turns} turns`,
			`${kilo(written)} written + ${kilo(read)} read from cache`,
			`${kilo(output)} out`,
		].join(" · "),
		usd: listUsd * (1 + call.retryOverhead),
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

// A fixed price per unit (a profile, a request, a minute of audio), paid for
// `usesPerCandidate` units.
export function fee(item: {
	name: string;
	why: string;
	usdPerUse: number;
	// What one use is, for the simulator: "profile", "minute".
	unit: string;
	usesPerCandidate: number;
}): LineItem {
	return {
		name: item.name,
		why: item.why,
		detail: `$${times(item.usdPerUse, 5)} per ${item.unit} × ${times(item.usesPerCandidate)}`,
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

// The price that keeps `grossMargin` of it after paying `costEgp`, rounded up. The gross
// margin is the share of our price we keep after paying vendors: 0.7 means the cost is
// 30% of the price.
export function priceEgp({
	costEgp,
	grossMargin,
	pricing,
}: {
	costEgp: number;
	grossMargin: number;
	pricing: Pricing;
}): number {
	const exact = costEgp / (1 - grossMargin);
	return Math.ceil(exact / pricing.roundUpToEgp) * pricing.roundUpToEgp;
}

// The whole-percent gross margin that prices `stage` at `priceEgp` per candidate, or as close
// under it as whole percents and rounding allow; never below 0, for a price under cost. The
// simulator opens on today's prices this way, since its sliders set margins.
export function marginFor({ stage, priceEgp }: { stage: Stage; priceEgp: number }): number {
	const exact = 1 - stageCostEgp(stage) / priceEgp;
	return Math.max(0, Math.floor(exact * 100) / 100);
}

// A stage's cost per candidate, in EGP.
export function stageCostEgp(stage: Stage): number {
	return toEgp(stage.items.reduce((sum, item) => sum + item.usd, 0));
}

// What we charge per candidate for a stage at `grossMargin`, in EGP.
export function stagePriceEgp({ stage, grossMargin }: { stage: Stage; grossMargin: number }) {
	return priceEgp({ costEgp: stageCostEgp(stage), grossMargin, pricing: stage.pricing });
}

// The stages a job's applicants go through, each with the share of applicants who reach
// it (every applicant is screened: 1, the shortlist is assessed: 0.2) and the word for
// those candidates in the simulator ("Screened", "Assessed"). A stage the job does not
// have (a screening call that is off) stays listed, inactive, with a share of 0, so every
// job has the same stages in the same order.
export type Funnel = { stage: Stage; share: number; reached: string; active: boolean }[];

export type JobEconomics = {
	applicants: number;
	stages: {
		name: string;
		reached: string;
		// Whether the job has this stage.
		active: boolean;
		candidates: number;
		grossMargin: number;
		costPerCandidateEgp: number;
		pricePerCandidateEgp: number;
		costEgp: number;
		revenueEgp: number;
	}[];
	overheadEgp: number;
	costEgp: number;
	revenueEgp: number;
	profitEgp: number;
	// Profit as a share of revenue: a little under the gross margins, after overhead.
	margin: number;
};

// One stage of a job: its candidates, margin, price and totals.
export type JobStage = JobEconomics["stages"][number];

// One job with `applicants` applicants, in EGP, each stage priced at its own gross margin
// (`grossMargins`, one per funnel stage, in the funnel's order):
//
// candidates at a stage = applicants × the stage's share
// stage cost            = candidates × the stage's cost per candidate
// stage revenue         = candidates × the stage's price per candidate at its margin
// overhead              = fixed monthly bills ÷ jobs per month
// profit                = revenue − stage costs − overhead
// margin                = profit ÷ revenue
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
	const stages = funnel.map(({ stage, share, reached, active }, index) => {
		const grossMargin = grossMargins.at(index);
		if (grossMargin === undefined) throw new Error(`${stage.name} has no gross margin`);
		const candidates = applicants * share;
		const costPerCandidateEgp = stageCostEgp(stage);
		const pricePerCandidateEgp = stagePriceEgp({ stage, grossMargin });
		return {
			name: stage.name,
			reached,
			active,
			candidates,
			grossMargin,
			costPerCandidateEgp,
			pricePerCandidateEgp,
			costEgp: candidates * costPerCandidateEgp,
			revenueEgp: candidates * pricePerCandidateEgp,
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

// A number with at most `decimals` decimals, trailing zeros dropped: 0.75, 10.65.
function times(count: number, decimals = 2): string {
	return String(Number(count.toFixed(decimals)));
}

// One piece of hiring work a company's people would do without us.
export type Task = {
	name: string;
	who: "recruiter" | "senior";
	// Minutes per candidate it applies to.
	minutes: number;
	// The share of a job's applicants it applies to.
	share: number;
	// Done by each senior in the interview, not once.
	perInterviewer: boolean;
};

export type CompanySavings = {
	recruiterHours: number;
	seniorHours: number;
	savedEgp: number;
};

// What a company saves on one job with `applicants` applicants, `interviewers` seniors in
// each interview:
//
// hours for a task = minutes × applicants × share (× interviewers if per interviewer) ÷ 60
// hourly cost      = monthly salary × employer cost multiplier ÷ working hours a month
// saved            = recruiter hours × recruiter's hourly cost
//                    + senior hours × senior's hourly cost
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
	people: Record<Task["who"], { monthlySalaryEgp: number }>;
	employment: { employerCostMultiplier: number; workingHoursPerMonth: number };
}): CompanySavings {
	const hoursFor = (who: Task["who"]) =>
		tasks
			.filter((task) => task.who === who)
			.reduce((sum, task) => {
				const heads = task.perInterviewer ? interviewers : 1;
				return sum + (task.minutes * applicants * task.share * heads) / 60;
			}, 0);
	const hourlyEgp = (who: Task["who"]) =>
		(people[who].monthlySalaryEgp * employment.employerCostMultiplier) /
		employment.workingHoursPerMonth;

	const recruiterHours = hoursFor("recruiter");
	const seniorHours = hoursFor("senior");
	return {
		recruiterHours,
		seniorHours,
		savedEgp: recruiterHours * hourlyEgp("recruiter") + seniorHours * hourlyEgp("senior"),
	};
}

function kilo(tokens: number): string {
	return `${(tokens / 1000).toFixed(1)}k`;
}
