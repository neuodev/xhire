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

import { count, type Egp, egp, fraction, type LlmModel, MODELS, pricesFor, Q } from "@xhire/common";

import {
	batchMultiplier,
	type ClaudeModel,
	type ClefModel,
	clefPriceByModel,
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
	step: number;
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
 * Adds up a list of tokens-times-rates, over the million tokens the rates are for.
 *   usd(3).times(tokens(2_000)) + usd(15).times(tokens(1_000)) → (6,000 + 15,000) / 1,000,000 = $0.021
 */
function sumTokenCosts(spend: readonly Q<"usd">[]): Q<"usd"> {
	return Q.sum(usd.zero, ...spend).over(MILLION_TOKENS);
}

/**
 * One Claude call, made `calls` times for each candidate (once per repository, say).
 *
 * Tokens are split by how they are billed:
 * - cache.tokens: the part of the prompt that is identical for every candidate of a
 *   job (instructions, job description, rubric). The first candidate writes it to the
 *   cache; the next ones read it at a tenth of the price. `cache.candidates` says
 *   how many candidates share one write before the cache expires.
 * - tokens.input: the part that is different for each candidate (CV, profiles, code).
 * - tokens.output: the answer we keep (a scorecard, a summary).
 * - tokens.thinking: the model's reasoning before it answers; billed as output.
 *
 * cost per call = (written × cacheWrite + read × cacheRead + input × input
 *                  + (output + thinking) × output) / 1,000,000
 *                 × 0.5 when sent through the Batch API
 * cost per candidate = cost per call × calls
 */
export function buildClaudeItem(call: {
	name: string;
	why: string;
	model: ClaudeModel;
	/** The cached prefix: its tokens, and the candidates who share one write of it. */
	cache: { tokens: number; candidates: number };
	/** The tokens sent fresh, written as the answer, and thought before it. */
	tokens: { input: number; output: number; thinking: number };
	batch: boolean;
	/** The calls for each candidate. */
	calls: number;
}): LineItem {
	/** Each candidate's part of the one cache write, and what they read: 9,000 over 3 → 3,000 and 6,000. */
	const prefixTokens = tokens(call.cache.tokens);
	const writtenTokens = prefixTokens.over(count(call.cache.candidates));
	const readTokens = prefixTokens.minus(writtenTokens);

	/**
	 * The model's prices for a prompt this long, the cached prefix and the input together: Haiku's
	 * rise fivefold over 100,000 tokens, so 1,500 + 108,000 is priced at $0.50 in, not $0.10.
	 */
	const price = pricesFor(call.model, {
		tokens: {
			inputTokens: call.tokens.input,
			outputTokens: call.tokens.output,
			cacheWriteTokens: 0,
			cacheReadTokens: call.cache.tokens,
		},
	});

	/** Each kind of token at its own rate, thinking billed as output. */
	const listUsd = sumTokenCosts([
		usd(price.cacheWrite).times(writtenTokens),
		usd(price.cacheRead).times(readTokens),
		usd(price.input).times(tokens(call.tokens.input)),
		usd(price.output).times(tokens(call.tokens.output).plus(tokens(call.tokens.thinking))),
	]);
	const discount = fraction(call.batch ? batchMultiplier : 1);
	const usdPerCall = listUsd.times(discount);

	const parts = [
		call.model,
		`${formatKilo(call.cache.tokens)} cached + ${formatKilo(call.tokens.input)} in`,
		`${formatKilo(call.tokens.output)} out + ${formatKilo(call.tokens.thinking)} thinking`,
	];
	if (call.batch) parts.push("batch");
	if (call.calls !== 1) parts.push(`× ${formatCount(call.calls)}`);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		vendor: "anthropic",
		usd: usdPerCall.times(count(call.calls)).units,
	};
}

/**
 * What each request of a live Claude conversation adds, as a real call billed them
 * (interview.ts measures them): a request is an answer to the candidate, or a tool call.
 */
export type ConversationRequest = {
	/** Tokens sent fresh, uncached: the candidate's latest words, a tool's result. */
	input: number;
	/** Tokens Claude writes: its answer or tool call, its thinking included. */
	output: number;
	/** Tokens written to the cache after the first request, which writes the prompt. */
	written: number;
	/** What the context each request reads from the cache grows by, request to request. */
	growth: number;
};

/**
 * A live conversation with Claude: `requests` requests, each an answer or a tool call.
 *
 * The API keeps no memory between requests, so every request sends the whole conversation so far.
 * Prompt caching makes that affordable: the first request writes the prompt to the cache, and
 * every later one reads all the context before it at a tenth of the input price or less, writes
 * what is new, and sends its newest part fresh. The context read grows by `request.growth` a
 * request, so what is read grows with the square of the requests: request 200 reads all 199
 * before it.
 *
 *   written  prompt + written × (requests − 1)
 *   read     request 1 reads nothing, request k reads prompt + growth × (k − 2)
 *            → (requests − 1) × prompt + growth × (requests − 1) × (requests − 2) / 2
 *   input    input × requests; output output × requests
 *
 * Priced at the tier of its longest request, the last. The Batch API does not fit here: the
 * candidate is waiting for each answer.
 */
export function buildConversationItem(call: {
	name: string;
	why: string;
	/**
	 * The pipeline's LLM, billed by its provider: Claude by Anthropic, gpt-6-luna by OpenAI, an
	 * open-weight model on Workers AI by Cloudflare.
	 */
	model: LlmModel;
	/**
	 * Who the agent is, how to hold the call, the job, the candidate, the plan: the first request's,
	 * in tokens.
	 */
	prompt: number;
	/** Requests over the call. */
	requests: number;
	/** What each request adds (ConversationRequest). */
	request: ConversationRequest;
}): LineItem {
	const requests = count(call.requests);
	const later = count(Math.max(0, call.requests - 1));
	const prompt = tokens(call.prompt);
	const growth = tokens(call.request.growth);

	/**
	 * What is written to and read from the cache. A 15,100-token prompt, 545 written and 116 grown a
	 * request, 121 requests:
	 *   written  15,100 + 545 × 120 = 80,500
	 *   read     120 × 15,100 + 116 × 120 × 119 / 2 = 1,812,000 + 828,240 = 2,640,240
	 */
	const written = prompt.plus(tokens(call.request.written).times(later));
	const pairs = count((Math.max(0, call.requests - 1) * Math.max(0, call.requests - 2)) / 2);
	const read = prompt.times(later).plus(growth.times(pairs));

	/** The fresh input and the output: 128 and 199 a request × 121 → 15,488 in, 24,079 out. */
	const input = tokens(call.request.input).times(requests);
	const output = tokens(call.request.output).times(requests);

	/** The prices at the last request's length, its tier: 15,100 + 116 × 119 = 28,904 tokens. */
	const longest = prompt.plus(growth.times(count(Math.max(0, call.requests - 2))));
	const price = pricesFor(call.model, {
		tokens: {
			inputTokens: call.request.input,
			outputTokens: call.request.output,
			cacheWriteTokens: 0,
			cacheReadTokens: longest.toNumber(),
		},
	});
	const listUsd = sumTokenCosts([
		usd(price.input).times(input),
		usd(price.cacheWrite).times(written),
		usd(price.cacheRead).times(read),
		usd(price.output).times(output),
	]);

	return {
		name: call.name,
		why: call.why,
		detail: [
			call.model,
			`${formatCount(call.requests)} requests`,
			`${formatKilo(input.toNumber())} in + ${formatKilo(written.toNumber())} written + ${formatKilo(read.toNumber())} read from cache`,
			`${formatKilo(output.toNumber())} out`,
		].join(" · "),
		vendor: MODELS[call.model].provider,
		usd: listUsd.units,
	};
}

/**
 * A live conversation with a speech-to-speech model, billed in tokens: it hears the candidate's
 * audio and speaks its answers as audio, `turns` times. As with Claude (`buildConversationItem`), every
 * turn sends the whole session so far again: the prompt (text) and all the audio of the turns before.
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
export function buildSpeechConversationItem(call: {
	name: string;
	why: string;
	model: string;
	/** Who bills the model: OpenAI or Google. */
	vendor: "openai" | "google";
	text: TokenPrices;
	audio: TokenPrices;
	/** Who the agent is, the job, the candidate, the plan: text, sent at the start, in tokens. */
	prompt: number;
	turns: number;
	/** The tokens of each turn. */
	turn: {
		/** The candidate's audio the model hears. */
		heard: number;
		/** The agent's audio the model speaks. */
		spoken: number;
		/** The text the model thinks. */
		thinking: number;
	};
}): LineItem {
	const turns = count(call.turns);
	const prompt = tokens(call.prompt);
	const heard = tokens(call.turn.heard);
	const spoken = tokens(call.turn.spoken);

	/** The turns before each turn, added up: 3 turns → 0 + 1 + 2 = 3. */
	const earlierTurns = count((call.turns * (call.turns - 1)) / 2);

	/** The prompt once new, then again every later turn: 1,000 × 2 = 2,000 tokens resent. */
	const resentPrompt = prompt.times(count(Math.max(0, call.turns - 1)));

	/** Each turn's audio, resent on every turn after it: 300 × 3 = 900 tokens. */
	const resentAudio = heard.plus(spoken).times(earlierTurns);

	const listUsd = sumTokenCosts([
		usd(call.text.input).times(prompt),
		usd(call.text.cached).times(resentPrompt),
		usd(call.audio.input).times(heard.times(turns)),
		usd(call.audio.cached).times(resentAudio),
		usd(call.audio.output).times(spoken.times(turns)),
		usd(call.text.output).times(tokens(call.turn.thinking).times(turns)),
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
 * One Clef request, made `requests` times for each candidate: a state (the text Clef judges) and
 * the questions it answers about it. Clef bills input tokens only, so the answers are free.
 *
 * cost per request = (tokens.state + questions × tokens.question) × input price / 1,000,000
 * cost per candidate = cost per request × requests
 */
export function buildClefItem(call: {
	name: string;
	why: string;
	model: ClefModel;
	/** The tokens Clef reads. */
	tokens: {
		/** The state: the text it judges. */
		state: number;
		/**
		 * One question with its answer options or scale, e.g. "Years of backend experience,
		 * on a scale of 1 to 5, where 1 is …".
		 */
		question: number;
	};
	questions: number;
	/** The requests for each candidate. */
	requests: number;
}): LineItem {
	const inputTokens = tokens(call.tokens.state).plus(
		tokens(call.tokens.question).times(count(call.questions)),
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
		`${formatKilo(call.tokens.state)} state + ${call.questions} questions = ${inputKilo} in`,
	];
	if (call.requests !== 1) parts.push(`× ${formatCount(call.requests)}`);
	const usdPerRequest = sumTokenCosts([usd(clefPriceByModel[call.model].input).times(inputTokens)]);

	return {
		name: call.name,
		why: call.why,
		detail: parts.join(" · "),
		vendor: "cloudflare",
		usd: usdPerRequest.times(count(call.requests)).units,
	};
}

/** The most questions one Clef request takes. */
const CLEF_MAX_QUESTIONS = 64;

/** The most tokens one Clef request holds. */
const CLEF_CONTEXT_TOKENS = tokens(64_000);

/**
 * A fixed price per unit (a profile, a request, a minute of audio), paid for `uses` units
 * a candidate to `vendor`.
 */
export function buildFeeItem(item: {
	name: string;
	why: string;
	/** Who bills it: "apify" for a LinkedIn profile, "google" for a minute of Gemini's transcription. */
	vendor: Vendor;
	/** In USD per unit. */
	price: number;
	/** What one use is, for the simulator: "profile", "minute". */
	unit: string;
	/** The units for each candidate. */
	uses: number;
}): LineItem {
	return {
		name: item.name,
		why: item.why,
		detail: `$${formatCount(item.price, 5)} per ${item.unit} × ${formatCount(item.uses)}`,
		vendor: item.vendor,
		usd: usd(item.price).times(count(item.uses)).units,
	};
}

/**
 * Converts an amount of USD to what it costs us in EGP at `rate` pounds a dollar. The rate is a
 * parameter, not read from rates.ts, so the simulator can price everything at the rate it assumes;
 * rates.ts's `currency.rate` is today's, where it opens.
 *
 *   $1 at 53 EGP → 53 EGP;  $2.50 at 60 EGP → 150 EGP
 */
export function convertToEgp({ amount, rate }: { amount: Usd; rate: number }): Egp {
	return egp(rate).times(usd.of(amount)).units;
}

/**
 * Prices a `cost` so the price keeps `margin` of it after paying the cost, rounded up. The gross
 * margin is the share of our price we keep after paying vendors: 0.7 means the cost is
 * 30% of the price.
 *
 *   80.41 EGP at 0.63, in steps of 5 → 80.41 / (0.37 × 5) = 43.46… → 44 steps → 220 EGP
 */
export function priceCost({
	cost,
	margin,
	pricing,
}: {
	cost: Egp;
	/** The gross margin to keep: 0.63. */
	margin: number;
	pricing: Pricing;
}): Egp {
	const kept = WHOLE.minus(fraction(margin));
	const step = count(pricing.step);
	const steps = egp.of(cost).div(kept.times(step)).roundUp();
	return steps.times(step).units;
}

/**
 * Costs a stage per candidate in EGP: its items' USD added up, at `rate` pounds a dollar.
 *
 *   items of $0.25 and $0.75 at 53 EGP → $1 → 53 EGP
 */
export function costStage({ stage, rate }: { stage: Stage; rate: number }): Egp {
	const items = stage.items.map((item) => usd.of(item.usd));
	return convertToEgp({ amount: Q.sum(usd.zero, ...items).units, rate });
}

/**
 * Prices a stage per candidate at the gross `margin`, its cost taken at `rate` pounds a dollar.
 *
 *   a stage costing 53 EGP at 0.5, in whole pounds → 53 / 0.5 = 106 EGP
 */
export function priceStage({
	stage,
	margin,
	rate,
}: {
	stage: Stage;
	margin: number;
	rate: number;
}): Egp {
	const cost = costStage({ stage, rate });
	return priceCost({ cost, margin, pricing: stage.pricing });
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
		/** "Technical interview". */
		name: string;
		/** The word for its candidates: "Interviewed". */
		reached: string;
		/** How many reach it: applicants × its share. */
		candidates: Candidates;
		/** The gross margin: the share of its price we keep, to the whole percent: 0.63; below 0 under cost. */
		margin: number;
		/** One candidate at it. */
		candidate: {
			/** What one candidate costs us at it. */
			cost: Egp;
			/** What we charge for one candidate at it. */
			price: Egp;
		};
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
 * Tallies one job with `applicants` applicants, in EGP at `rate` pounds a dollar, each stage at its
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
export function tallyJob({
	applicants,
	funnel,
	prices,
	rate,
}: {
	applicants: number;
	funnel: Funnel;
	/** What one candidate pays at each stage, in the funnel's order. */
	prices: Egp[];
	/** EGP per USD (`convertToEgp`). */
	rate: number;
}): JobEconomics {
	const stages = funnel.map(({ stage, share, reached }, index) => {
		const pricePerCandidate = prices.at(index);
		if (pricePerCandidate === undefined) throw new Error(`${stage.name} has no price`);
		const reaching = candidatesOf(applicants).times(fraction(share));
		const costPerCandidate = costStage({ stage, rate });
		const price = egp.of(pricePerCandidate);
		const kept = price.minus(egp.of(costPerCandidate));
		return {
			name: stage.name,
			reached,
			candidates: reaching.units,
			margin: calculateMargin({ profit: kept, revenue: price }),
			candidate: { cost: costPerCandidate, price: pricePerCandidate },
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
		margin: calculateMargin({ profit, revenue }),
	};
}

/**
 * Calculates profit as a share of revenue, to the whole percent; none for no revenue. A job's, or
 * one stage's per candidate (its price less its cost, of its price).
 *   4,000 of 5,000 EGP → 0.8;  −10 of 50 EGP → −0.2;  anything of 0 → 0
 */
function calculateMargin({ profit, revenue }: { profit: Q<"egp">; revenue: Q<"egp"> }): number {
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
	role: "recruiter" | "senior";
	/** Minutes per candidate it applies to. */
	minutes: number;
	/** The share of a job's applicants it applies to. */
	share: number;
	/** Done by each senior in the interview, not once. */
	perInterviewer: boolean;
};

/** What one job would take of a company's own people, and what that time costs it. */
export type CompanySavings = {
	/** Its people's hours on the job. */
	hours: {
		/** Its recruiters'. */
		recruiter: Hours;
		/** Its seniors'. */
		senior: Hours;
	};
	/** What all those hours cost the company. */
	saved: Egp;
};

/**
 * Estimates what a company saves on one job with `applicants` applicants, `interviewers` seniors
 * in each interview:
 *
 * hours for a task = minutes × applicants × share (× interviewers if per interviewer) ÷ 60
 * hourly cost      = monthly salary × employer cost multiplier ÷ working hours a month
 * saved            = recruiter hours × recruiter's hourly cost
 *                    + senior hours × senior's hourly cost
 */
export function estimateSavings({
	applicants,
	interviewers,
	tasks,
	salaryByRole,
	employment,
}: {
	applicants: number;
	interviewers: number;
	tasks: Task[];
	/** Each role's gross monthly salary, in EGP. */
	salaryByRole: Record<Task["role"], number>;
	employment: {
		/** What an employee costs, as a multiple of their salary. */
		multiplier: number;
		/** Working hours a month. */
		hours: number;
	};
}): CompanySavings {
	/** 30 minutes × 100 applicants × a share of 0.5 → 1,500 minutes → 25 hours. */
	const countHours = (role: Task["role"]) => {
		const minutes = tasks
			.filter((task) => task.role === role)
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
	const priceHour = (role: Task["role"]) =>
		egp(salaryByRole[role]).times(hundredths(employment.multiplier)).over(hours(employment.hours));

	const recruiterHours = countHours("recruiter");
	const seniorHours = countHours("senior");
	const recruiterCost = priceHour("recruiter").times(recruiterHours);
	const seniorCost = priceHour("senior").times(seniorHours);
	return {
		hours: { recruiter: recruiterHours.units, senior: seniorHours.units },
		saved: recruiterCost.plus(seniorCost).units,
	};
}

/** Tokens in thousands, to one decimal: 12,345 → "12.3k". */
function formatKilo(amount: number): string {
	return `${(amount / 1000).toFixed(1)}k`;
}
