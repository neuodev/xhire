/**
 * The arithmetic behind every stage and job. A stage is a list of line items; each helper
 * below turns one kind of spend (a Claude call or live conversation, a Clef request, a
 * per-unit fee) into a line item costing the expected USD for ONE candidate, at its vendor's
 * own price, with who that vendor is: every vendor is paid directly. Our own infrastructure
 * (containers, storage, servers) is not costed. Stages and the job only declare inputs; all the
 * maths lives here, in the math
 * module's whole numbers (cost/units.ts), so a formula is written once and reads the same
 * everywhere.
 */

import { count, type Egp, egp, fraction, pricesFor, Q } from "@xhire/common";

import {
	batchMultiplier,
	type ClaudeModel,
	type ClefModel,
	claude,
	clef,
	type TokenPrices,
	type Vendor,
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

/** One thing we pay for at a stage, at its expected cost for one candidate. */
export type LineItem = {
	/** What it is: "Speech-to-text". */
	name: string;
	/** One sentence on what this spend is for. */
	why: string;
	/** What went into the number, for the simulator. */
	detail: string;
	/** Who bills it, as the simulator's cost tables show. */
	vendor: Vendor;
	/** Expected cost for one candidate, at the vendor's price. */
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

/** One step a candidate goes through, priced on its own. */
export type Stage = {
	/** "Screening interview". */
	name: string;
	/** Everything we pay for one candidate at it. */
	items: LineItem[];
	/** How its price is rounded. */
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
 * cost per candidate = cost per call × callsPerCandidate
 */
export function claudeItem(call: {
	name: string;
	why: string;
	model: ClaudeModel;
	cachedPrefixTokens: number;
	candidatesPerCacheWrite: number;
	inputTokens: number;
	outputTokens: number;
	thinkingTokens: number;
	batch: boolean;
	/** The calls for each candidate. */
	callsPerCandidate: number;
}): LineItem {
	/** Each candidate's part of the one cache write, and what they read: 9,000 over 3 → 3,000 and 6,000. */
	const prefixTokens = tokens(call.cachedPrefixTokens);
	const writtenTokens = prefixTokens.over(count(call.candidatesPerCacheWrite));
	const readTokens = prefixTokens.minus(writtenTokens);

	/**
	 * The model's prices for a prompt this long, the cached prefix and the input together: Haiku's
	 * rise fivefold over 100,000 tokens, so 1,500 + 108,000 is priced at $0.50 in, not $0.10.
	 */
	const price = pricesFor(call.model, {
		tokens: {
			inputTokens: call.inputTokens,
			outputTokens: call.outputTokens,
			cacheWriteTokens: 0,
			cacheReadTokens: call.cachedPrefixTokens,
		},
	});

	/** Each kind of token at its own rate, thinking billed as output. */
	const listUsd = perMillionTokens([
		usd(price.cacheWrite).times(writtenTokens),
		usd(price.cacheRead).times(readTokens),
		usd(price.input).times(tokens(call.inputTokens)),
		usd(price.output).times(tokens(call.outputTokens).plus(tokens(call.thinkingTokens))),
	]);
	const discount = fraction(call.batch ? batchMultiplier : 1);
	const usdPerCall = listUsd.times(discount);

	const parts = [
		call.model,
		`${formatKilo(call.cachedPrefixTokens)} cached + ${formatKilo(call.inputTokens)} in`,
		`${formatKilo(call.outputTokens)} out + ${formatKilo(call.thinkingTokens)} thinking`,
	];
	if (call.batch) parts.push("batch");
	if (call.callsPerCandidate !== 1) parts.push(`× ${formatCount(call.callsPerCandidate)}`);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		vendor: "anthropic",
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
 *        / 1,000,000
 * Thinking is not sent back on later turns, so it is billed once, as output.
 * The Batch API does not fit here: the candidate is waiting for each answer.
 */
export function conversationItem(call: {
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
}): LineItem {
	const price = claude[call.model];

	/**
	 * Turn by turn, what is read from the cache (all the context before it) and written to it
	 * (what is new). A 2,000-token prompt, 100 tokens said and 200 answered a turn, 3 turns:
	 *   turn 1: read 0,     write 2,000 + 100 = 2,100
	 *   turn 2: read 2,100, write 200 + 100   = 300
	 *   turn 3: read 2,400, write 300
	 *   → 4,500 read, 2,700 written
	 */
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

	/** Every answer and its thinking, billed as output once: (200 + 0) × 3 turns = 600. */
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
			`${formatKilo(written.toNumber())} written + ${formatKilo(read.toNumber())} read from cache`,
			`${formatKilo(output.toNumber())} out`,
		].join(" · "),
		vendor: "anthropic",
		usd: listUsd.units,
	};
}

/**
 * A live conversation with a speech-to-speech model, billed in tokens: it hears the candidate's
 * audio and speaks its answers as audio, `turns` times. As with Claude (`conversationItem`), every turn
 * sends the whole session so far again: the prompt (text) and all the audio of the turns before.
 * What is sent again is billed at the `cached` price, the input price for a model with no cache.
 *
 *   text in   = prompt × input + prompt × (turns − 1) × cached
 *   audio in  = heard × turns × input
 *               + (heard + spoken) × (0 + 1 + … + (turns − 1)) × cached
 *   out       = spoken × turns × audio output + thinking × turns × text output
 *   cost      = (text in + audio in + out) / 1,000,000
 *
 *   gpt-realtime-2.1, a 1,000-token prompt, 100 tokens heard and 200 spoken a turn, 3 turns:
 *     text in  = 1,000 × 4 + 1,000 × 2 × 0.4             = 4,800
 *     audio in = 100 × 3 × 32 + 300 × (0 + 1 + 2) × 0.4  = 9,600 + 360 = 9,960
 *     out      = 200 × 3 × 64                            = 38,400
 *     → 53,160 / 1,000,000 = $0.05316
 */
export function speechConversationItem(call: {
	name: string;
	why: string;
	model: string;
	/** Who bills the model: OpenAI or Google. */
	vendor: "openai" | "google";
	text: TokenPrices;
	audio: TokenPrices;
	/** Who the agent is, the job, the candidate, the plan: text, sent at the start. */
	promptTokens: number;
	turns: number;
	/** The candidate's audio the model hears each turn. */
	heardTokensPerTurn: number;
	/** The agent's audio the model speaks each turn. */
	spokenTokensPerTurn: number;
	thinkingTokensPerTurn: number;
}): LineItem {
	const turns = count(call.turns);
	const prompt = tokens(call.promptTokens);
	const heard = tokens(call.heardTokensPerTurn);
	const spoken = tokens(call.spokenTokensPerTurn);

	/** The turns before each turn, added up: 3 turns → 0 + 1 + 2 = 3. */
	const earlierTurns = count((call.turns * (call.turns - 1)) / 2);

	/** The prompt once new, then again every later turn: 1,000 × 2 = 2,000 tokens resent. */
	const resentPrompt = prompt.times(count(Math.max(0, call.turns - 1)));

	/** Each turn's audio, resent on every turn after it: 300 × 3 = 900 tokens. */
	const resentAudio = heard.plus(spoken).times(earlierTurns);

	const listUsd = perMillionTokens([
		usd(call.text.input).times(prompt),
		usd(call.text.cached).times(resentPrompt),
		usd(call.audio.input).times(heard.times(turns)),
		usd(call.audio.cached).times(resentAudio),
		usd(call.audio.output).times(spoken.times(turns)),
		usd(call.text.output).times(tokens(call.thinkingTokensPerTurn).times(turns)),
	]);

	return {
		name: call.name,
		why: call.why,
		detail: [
			call.model,
			`${call.turns} turns`,
			`${formatKilo(heard.times(turns).toNumber())} heard + ${formatKilo(spoken.times(turns).toNumber())} spoken`,
			`${formatKilo(resentAudio.toNumber())} audio resent`,
		].join(" · "),
		vendor: call.vendor,
		usd: listUsd.units,
	};
}

/**
 * One Clef request, made `requestsPerCandidate` times: a state (the text Clef judges) and the
 * questions it answers about it. Clef bills input tokens only, so the answers are free.
 *
 * cost per request = (state + questions × tokensPerQuestion) × input price / 1,000,000
 * cost per candidate = cost per request × requestsPerCandidate
 */
export function clefItem(call: {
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
	/** The requests for each candidate. */
	requestsPerCandidate: number;
}): LineItem {
	const inputTokens = tokens(call.stateTokens).plus(
		tokens(call.tokensPerQuestion).times(count(call.questions)),
	);
	const inputKilo = formatKilo(inputTokens.toNumber());
	if (call.questions > CLEF_MAX_QUESTIONS)
		throw new Error(`${call.name}: Clef takes at most ${CLEF_MAX_QUESTIONS} questions per request`);
	if (inputTokens.gt(CLEF_CONTEXT_TOKENS))
		throw new Error(
			`${call.name}: ${inputTokens.toString()} tokens exceed Clef's ${CLEF_CONTEXT_TOKENS.toString()}-token context`,
		);

	const parts = [
		call.model,
		`${formatKilo(call.stateTokens)} state + ${call.questions} questions = ${inputKilo} in`,
	];
	if (call.requestsPerCandidate !== 1) parts.push(`× ${formatCount(call.requestsPerCandidate)}`);
	const usdPerRequest = perMillionTokens([usd(clef[call.model].input).times(inputTokens)]);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		vendor: "clef",
		usd: usdPerRequest.times(count(call.requestsPerCandidate)).units,
	};
}

/** The most questions one Clef request takes. */
const CLEF_MAX_QUESTIONS = 64;

/** The most tokens one Clef request holds. */
const CLEF_CONTEXT_TOKENS = tokens(64_000);

/**
 * A fixed price per unit (a profile, a request, a minute of audio), paid for
 * `usesPerCandidate` units to `vendor`.
 */
export function feeItem(item: {
	name: string;
	why: string;
	/** Who bills it: "apify" for a LinkedIn profile, "google" for a minute of Gemini's transcription. */
	vendor: Vendor;
	usdPerUse: number;
	/** What one use is, for the simulator: "profile", "minute". */
	unit: string;
	usesPerCandidate: number;
}): LineItem {
	return {
		name: item.name,
		why: item.why,
		detail: `$${formatCount(item.usdPerUse, 5)} per ${item.unit} × ${formatCount(item.usesPerCandidate)}`,
		vendor: item.vendor,
		usd: usd(item.usdPerUse).times(count(item.usesPerCandidate)).units,
	};
}

/**
 * What an amount of USD costs us in EGP at `usdToEgp` pounds a dollar. The rate is a parameter,
 * not read from rates.ts, so the simulator can price everything at the rate it assumes;
 * rates.ts's `currency.usdToEgp` is today's, where it opens.
 *
 *   $1 at 53 EGP → 53 EGP;  $2.50 at 60 EGP → 150 EGP
 */
export function toEgp({ amount, usdToEgp }: { amount: Usd; usdToEgp: number }): Egp {
	return egp(usdToEgp).times(usd.of(amount)).units;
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
 * A stage's cost per candidate in EGP: its items' USD added up, at `usdToEgp` pounds a dollar.
 *
 *   items of $0.25 and $0.75 at 53 EGP → $1 → 53 EGP
 */
export function stageCost({ stage, usdToEgp }: { stage: Stage; usdToEgp: number }): Egp {
	const items = stage.items.map((item) => usd.of(item.usd));
	return toEgp({ amount: Q.sum(usd.zero, ...items).units, usdToEgp });
}

/**
 * What we charge per candidate for a stage at `grossMargin`, its cost taken at `usdToEgp`
 * pounds a dollar.
 *
 *   a stage costing 53 EGP at 0.5, in whole pounds → 53 / 0.5 = 106 EGP
 */
export function stagePrice({
	stage,
	grossMargin,
	usdToEgp,
}: {
	stage: Stage;
	grossMargin: number;
	usdToEgp: number;
}): Egp {
	const cost = stageCost({ stage, usdToEgp });
	return priceAtMargin({ cost, grossMargin, pricing: stage.pricing });
}

/**
 * The stages a job's applicants go through, each with the share of applicants who reach
 * it (every applicant is analyzed: 1, the shortlist is assessed: 0.2) and the word for
 * those candidates in the simulator ("Analyzed", "Assessed").
 */
export type Funnel = { stage: Stage; share: number; reached: string }[];

/** One job's numbers, in EGP, stage by stage and in total. */
export type JobEconomics = {
	/** Who applied to the job. */
	applicants: number;
	/** Each stage of the funnel, in order. */
	stages: {
		/** "Interview". */
		name: string;
		/** The word for its candidates: "Interviewed". */
		reached: string;
		/** How many reach it: applicants × its share. */
		candidates: Candidates;
		/** The share of its price we keep, to the whole percent: 0.63; below 0 under cost. */
		grossMargin: number;
		/** What one candidate costs us at it. */
		costPerCandidate: Egp;
		/** What we charge for one candidate at it. */
		pricePerCandidate: Egp;
		/** Candidates × cost per candidate. */
		cost: Egp;
		/** Candidates × price per candidate. */
		revenue: Egp;
	}[];
	/** The stages' costs. */
	cost: Egp;
	/** The stages' revenue. */
	revenue: Egp;
	/** Revenue − cost. */
	profit: Egp;
	/** Profit as a share of revenue, to the whole percent. */
	margin: number;
};

/** One stage of a job: its candidates, margin, price and totals. */
export type JobStage = JobEconomics["stages"][number];

/**
 * One job with `applicants` applicants, in EGP at `usdToEgp` pounds a dollar, each stage at its
 * own price per candidate (`prices`, one per funnel stage, in the funnel's order):
 *
 * candidates at a stage = applicants × the stage's share
 * stage cost            = candidates × the stage's cost per candidate
 * stage revenue         = candidates × the stage's price per candidate
 * stage margin          = (price − cost per candidate) ÷ price
 * profit                = revenue − stage costs
 * margin                = profit ÷ revenue
 *
 * Our own infrastructure (servers, containers, storage, plans) is left out: only what the
 * vendors bill per candidate is costed.
 *
 *   the interview at 220 EGP, costing 80.41 → (220 − 80.41) / 220 = 0.6345… → 63%
 */
export function jobEconomics({
	applicants,
	funnel,
	prices,
	usdToEgp,
}: {
	applicants: number;
	funnel: Funnel;
	/** What one candidate pays at each stage, in the funnel's order. */
	prices: Egp[];
	/** EGP per USD (`toEgp`). */
	usdToEgp: number;
}): JobEconomics {
	const stages = funnel.map(({ stage, share, reached }, index) => {
		const pricePerCandidate = prices.at(index);
		if (pricePerCandidate === undefined) throw new Error(`${stage.name} has no price`);
		const reaching = candidatesOf(applicants).times(fraction(share));
		const costPerCandidate = stageCost({ stage, usdToEgp });
		const price = egp.of(pricePerCandidate);
		const kept = price.minus(egp.of(costPerCandidate));
		return {
			name: stage.name,
			reached,
			candidates: reaching.units,
			grossMargin: marginOf({ profit: kept, revenue: price }),
			costPerCandidate,
			pricePerCandidate,
			cost: egp.of(costPerCandidate).times(reaching).units,
			revenue: price.times(reaching).units,
		};
	});

	/** The stages' totals: 212 + 1,065 + 68 + 589 = 1,934 EGP cost. */
	const stageCosts = stages.map((stage) => egp.of(stage.cost));
	const stageRevenues = stages.map((stage) => egp.of(stage.revenue));
	const cost = Q.sum(egp.zero, ...stageCosts);
	const revenue = Q.sum(egp.zero, ...stageRevenues);
	const profit = revenue.minus(cost);

	return {
		applicants,
		stages,
		cost: cost.units,
		revenue: revenue.units,
		profit: profit.units,
		margin: marginOf({ profit, revenue }),
	};
}

/**
 * Profit as a share of revenue, to the whole percent; none for no revenue. A job's, or one
 * stage's per candidate (its price less its cost, of its price).
 *   4,000 of 5,000 EGP → 0.8;  −10 of 50 EGP → −0.2;  anything of 0 → 0
 */
function marginOf({ profit, revenue }: { profit: Q<"egp">; revenue: Q<"egp"> }): number {
	if (revenue.isZero()) return 0;
	return profit.div(revenue).to(hundredths).roundNearest().toNumber();
}

/** A number with at most `decimals` decimals, trailing zeros dropped: 0.75, 10.65. */
function formatCount(count: number, decimals = 2): string {
	return String(Number(count.toFixed(decimals)));
}

/** One piece of hiring work a company's people would do without us. */
export type Task = {
	/** "Read CVs". */
	name: string;
	/** Whose time it takes. */
	who: "recruiter" | "senior";
	/** Minutes per candidate it applies to. */
	minutes: number;
	/** The share of a job's applicants it applies to. */
	share: number;
	/** Done by each senior in the interview, not once. */
	perInterviewer: boolean;
};

/** What one job would take of a company's own people, and what that time costs it. */
export type CompanySavings = {
	/** Its recruiters' hours on the job. */
	recruiterHours: Hours;
	/** Its seniors' hours on the job. */
	seniorHours: Hours;
	/** What all those hours cost the company. */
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
	const hourlyCost = (who: Task["who"]) =>
		egp(people[who].monthlySalary)
			.times(hundredths(employment.employerCostMultiplier))
			.over(hours(employment.workingHoursPerMonth));

	const recruiterHours = hoursFor("recruiter");
	const seniorHours = hoursFor("senior");
	const recruiterCost = hourlyCost("recruiter").times(recruiterHours);
	const seniorCost = hourlyCost("senior").times(seniorHours);
	return {
		recruiterHours: recruiterHours.units,
		seniorHours: seniorHours.units,
		saved: recruiterCost.plus(seniorCost).units,
	};
}

/** Tokens in thousands, to one decimal: 12,345 → "12.3k". */
function formatKilo(amount: number): string {
	return `${(amount / 1000).toFixed(1)}k`;
}
