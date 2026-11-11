"use client";

import { egp, LLM_MODELS, STT_MODELS, TTS_MODELS, type VoiceModels } from "@xhire/common";
import { useId } from "react";

import { Select } from "@/components/common/select";
import {
	formatEgp,
	formatExactEgp,
	formatPercent,
	formatShare,
	formatWhole,
} from "@/components/dev/pricing/format";
import {
	ControlCard,
	SETTING_ROW,
	Segment,
	Segments,
	Setting,
} from "@/components/dev/pricing/parts";
import {
	listLlmPrices,
	listSpeechPrices,
	listSttPrices,
	listTtsPrices,
	type PriceRow,
} from "@/components/dev/pricing/prices";
import {
	type Counts,
	changeSetting,
	findStageBefore,
	isAllAt,
	LIMITS,
	REACHED,
	type Reached,
	readMostCandidates,
	setAllMargins,
	setApplicants,
	setCostRate,
	setCount,
	setPipeline,
	setPrice,
	setPriceRate,
	setSpeech,
	setVoiceKind,
} from "@/components/dev/pricing/scenario";
import type { JobStage } from "@/cost/calc";
import { grossMargins, shareByStage } from "@/cost/job";
import { jobsPostedPerMonth } from "@/cost/market";
import { currency, SPEECH_MODELS, SUMMARY_MODELS } from "@/cost/rates";
import { interviewerCounts } from "@/cost/savings";
import type { Scenario, VoicePicks } from "@/cost/scenario";
import type { Outcome } from "@/cost/simulate";

/**
 * The properties column: every control of the scenario, a card each, as Linear lays out a
 * project's properties beside it. The exchange rate first, as every cost rests on it, then in
 * the order a job runs (price, the candidates at each stage, the calls and their voice, the
 * summaries' model) and then the company and the market.
 *
 * Every card takes the same three props: the scenario, what the model makes of it (`outcome`, for
 * the costs and margins shown under the prices) and `onChange`, called with the whole new scenario. Each
 * builds that scenario with a function from scenario.ts, so no rule lives here.
 */

/** What every card of controls takes. */
type Props = {
	/** The scenario as it stands. */
	scenario: Scenario;
	/** What the cost model makes of it, for the prices shown next to the controls. */
	outcome: Outcome;
	/** Called with the whole new scenario on every change. */
	onChange(scenario: Scenario): void;
};

/** The cards, 8px apart, as a project's property cards are. */
export function Controls(props: Props) {
	return (
		<div className="flex flex-col gap-2">
			<ExchangeRate {...props} />
			<Prices {...props} />
			<Candidates {...props} />
			<Calls {...props} />
			<Summaries {...props} />
			<Market {...props} />
		</div>
	);
}

// --- Exchange rate ----------------------------------------------------------------------

/**
 * The two EGP per USD, in whole pounds: today's, every vendor's bill is converted at (the costs,
 * so the margins), and the one the margin presets price against, never under today's. Moving
 * either keeps the prices set; today's above the other raises it along (setCostRate).
 *
 *   Exchange rate
 *   Costs at today's, prices against ours, never under it.
 *   Today (costs)                     54 EGP
 *   Opens on 54 EGP.
 *   Prices against                    60 EGP
 *   Opens on 60 EGP.
 */
function ExchangeRate({ scenario, onChange }: Props) {
	return (
		<ControlCard
			title="Exchange rate"
			note="Costs at today's, prices against ours, never under it."
		>
			<Setting
				label="Today (costs)"
				suffix=" EGP"
				value={scenario.rate.cost}
				note={`Opens on ${formatEgp(currency.rate.units)}.`}
				min={LIMITS.rate.fewest}
				max={LIMITS.rate.most}
				onChange={(cost) => onChange(setCostRate(scenario, cost))}
			/>
			<Setting
				label="Prices against"
				suffix=" EGP"
				value={scenario.rate.price}
				note={`Opens on ${formatEgp(currency.pricing.units)}.`}
				min={scenario.rate.cost}
				max={LIMITS.rate.most}
				onChange={(price) => onChange(setPriceRate(scenario, price))}
			/>
		</ControlCard>
	);
}

// --- Prices -----------------------------------------------------------------------------

/**
 * What one candidate pays at each stage, a field per stage; the presets price every stage at one
 * gross margin (the share of the price we keep after paying vendors) on the costs as they stand.
 */
function Prices({ scenario, outcome, onChange }: Props) {
	return (
		<ControlCard
			title="Price per candidate"
			note="Or every stage at one gross margin, the share of the price we keep."
		>
			<Segments>
				{grossMargins.map((margin) => (
					<Segment
						key={margin}
						label={`All ${formatPercent(margin)}`}
						pressed={isAllAt(scenario, margin)}
						onPick={() => onChange(setAllMargins(scenario, margin))}
					/>
				))}
			</Segments>
			{outcome.job.stages.map((stage, index) => (
				<StagePrice
					key={stage.name}
					stage={stage}
					onChange={(price) => onChange(setPrice(scenario, index, price))}
				/>
			))}
		</ControlCard>
	);
}

/**
 * One stage's price, in whole pounds, with what a candidate costs us there and the margin the
 * price keeps.
 *
 *   Technical interview               220 EGP
 *   Costs 80.41 EGP · 63% margin
 */
function StagePrice({ stage, onChange }: { stage: JobStage; onChange(price: number): void }) {
	return (
		<Setting
			label={stage.name}
			suffix=" EGP"
			value={egp.of(stage.candidate.price).toNumber()}
			note={`Costs ${formatExactEgp(stage.candidate.cost)} · ${formatPercent(stage.margin)} margin`}
			min={LIMITS.price.fewest}
			onChange={onChange}
		/>
	);
}

// --- Candidates per job -----------------------------------------------------------------

/** Each reached stage's label, and the word for its candidates in the next stage's note. */
const WORDING_BY_STAGE: Record<Reached, { label: string; word: string }> = {
	called: { label: "Called", word: "called" },
	assessed: { label: "Assessed", word: "assessed" },
	interviewed: { label: "Interviewed", word: "interviewed" },
};

/**
 * A job's candidates, stage by stage: the applicants (every one of them screened), then how many
 * reach each stage after screening, each any number from 1 to the stage before's. Changing one never
 * changes another, but for a later stage that would now hold more, which scenario.ts brings down to it.
 *
 *   Applicants     100
 *   Called          40   40% of applicants
 *   Assessed        20   50% of those called, 20% of applicants
 *   Interviewed      5   25% of those assessed, 5% of applicants
 */
function Candidates({ scenario, onChange }: Props) {
	/** How many reach each stage, and the most each field takes (the stage before's count). */
	const countByStage = scenario.countByStage;
	const mostByStage = readMostCandidates(scenario);

	return (
		<ControlCard
			title="Candidates per job"
			note={`Every applicant is screened. The model expects ${formatPercent(shareByStage.called)} called, ${formatPercent(shareByStage.assessed)} assessed and ${formatPercent(shareByStage.interviewed)} interviewed.`}
		>
			<Setting
				label="Applicants"
				value={scenario.applicants}
				min={LIMITS.candidates.fewest}
				onChange={(applicants) => onChange(setApplicants(scenario, applicants))}
			/>
			{REACHED.map((stage) => (
				<ReachCount
					key={stage}
					stage={stage}
					countByStage={countByStage}
					mostByStage={mostByStage}
					applicants={scenario.applicants}
					onChange={(count) => onChange(setCount(scenario, stage, count))}
				/>
			))}
		</ControlCard>
	);
}

/**
 * One stage's count, capped by the stage before it.
 *
 *   Assessed                          20
 *   50% of those called, 20% of applicants
 */
function ReachCount({
	stage,
	countByStage,
	mostByStage,
	applicants,
	onChange,
}: {
	stage: Reached;
	countByStage: Counts;
	mostByStage: Counts;
	applicants: number;
	onChange(count: number): void;
}) {
	return (
		<Setting
			label={WORDING_BY_STAGE[stage].label}
			value={countByStage[stage]}
			note={describeReach({ stage, countByStage, applicants })}
			min={LIMITS.candidates.fewest}
			max={mostByStage[stage]}
			onChange={onChange}
		/>
	);
}

/**
 * Describes a stage's count as a share of the stage before it (when that is not the applicants)
 * and of all applicants.
 *
 *   called 40 of 100      → "40% of applicants"
 *   assessed 20, called 40 → "50% of those called, 20% of applicants"
 */
function describeReach({
	stage,
	countByStage,
	applicants,
}: {
	stage: Reached;
	countByStage: Counts;
	applicants: number;
}): string {
	const ofApplicants = `${formatShare(countByStage[stage], applicants)} of applicants`;
	const before = findStageBefore(stage);
	if (!before) return ofApplicants;
	const ofBefore = `${formatShare(countByStage[stage], countByStage[before])} of those ${WORDING_BY_STAGE[before].word}`;
	return `${ofBefore}, ${ofApplicants}`;
}

// --- Calls ------------------------------------------------------------------------------

/** Each tab's name: the pipeline's three models, or one model doing all three. */
const VOICE_TABS: { kind: VoicePicks["kind"]; label: string }[] = [
	{ kind: "pipeline", label: "STT · LLM · TTS" },
	{ kind: "speech", label: "Speech-to-speech" },
];

/**
 * The calls: how long the screening call runs (a longer call costs more per candidate, as speech
 * and voice are billed by the minute, so its price moves at the same margin), and what both calls
 * run on, as two tabs: the pipeline's speech-to-text, LLM and text-to-speech, or one
 * speech-to-speech model. The open tab is what the calls are priced on; each keeps its own pick,
 * opening on what the agent runs.
 */
function Calls(props: Props) {
	return (
		<ControlCard
			title="Calls"
			note="The screening interview and the interview, both on the voice picked here."
		>
			<Setting
				label="Screening length"
				suffix=" minutes"
				value={props.scenario.minutes}
				min={LIMITS.minutes.fewest}
				onChange={(minutes) => props.onChange(changeSetting(props.scenario, { minutes }))}
			/>
			<Segments>
				{VOICE_TABS.map((tab) => (
					<Segment
						key={tab.kind}
						label={tab.label}
						pressed={tab.kind === props.scenario.voice.kind}
						onPick={() => props.onChange(setVoiceKind(props.scenario, tab.kind))}
					/>
				))}
			</Segments>
			<PipelineTab {...props} />
			<SpeechTab {...props} />
		</ControlCard>
	);
}

/** The pipeline's tab: a select per slot, every id in @xhire/common's lists. */
function PipelineTab({ scenario, onChange }: Props) {
	if (scenario.voice.kind !== "pipeline") return null;

	/** Swaps one slot's model, keeping the other two. */
	const swapSlot = (change: Partial<VoiceModels>) => onChange(setPipeline(scenario, change));

	return (
		<>
			<ModelSelect
				label="Speech-to-text"
				models={STT_MODELS}
				picked={scenario.voice.pipeline.stt}
				listPrices={listSttPrices}
				onPick={(stt) => swapSlot({ stt })}
			/>
			<ModelSelect
				label="LLM"
				models={LLM_MODELS}
				picked={scenario.voice.pipeline.llm}
				listPrices={listLlmPrices}
				onPick={(llm) => swapSlot({ llm })}
			/>
			<ModelSelect
				label="Text-to-speech"
				models={TTS_MODELS}
				picked={scenario.voice.pipeline.tts}
				listPrices={listTtsPrices}
				onPick={(tts) => swapSlot({ tts })}
			/>
		</>
	);
}

/** The speech-to-speech tab: every model that hears, thinks and speaks on its own (rates.ts). */
function SpeechTab({ scenario, onChange }: Props) {
	if (scenario.voice.kind !== "speech") return null;
	return (
		<ModelSelect
			label="Model"
			models={SPEECH_MODELS}
			picked={scenario.voice.speech}
			listPrices={listSpeechPrices}
			onPick={(speech) => onChange(setSpeech(scenario, speech))}
		/>
	);
}

/**
 * One slot's models in a select (a call's voice, or the summaries' Claude), its label over it as a
 * model id is too long to sit beside it, and the picked model's prices under it, a row each
 * (prices.ts).
 *
 *   Text-to-speech
 *   [google/gemini-3.8-flash-tts            ⌄]
 *   Per M tokens            $0.50 in · $9.00 out
 *   From 2027-01-01         $1.00 in · $18.00 out
 *   Per 1,000 characters    ≈ $0.033712
 */
function ModelSelect<Model extends string>({
	label,
	models,
	picked,
	listPrices,
	onPick,
}: {
	label: string;
	models: readonly Model[];
	picked: Model;
	/** Lists a model's prices, a row each; it may price more models than `models` lists. */
	listPrices(model: NoInfer<Model>): PriceRow[];
	onPick(model: Model): void;
}) {
	const id = useId();

	/** Each model as an option, by its id. */
	const options = models.map((model) => ({ value: model, label: model }));

	/** The model picked by its id: the list's own, so its type is the slot's; none for null. */
	const pickById = (value: string | null) => {
		const model = models.find((candidate) => candidate === value);
		if (model !== undefined) onPick(model);
	};

	return (
		<div className="flex flex-col gap-1.5 py-1">
			<label htmlFor={id} className="text-ui-label text-body">
				{label}
			</label>
			<Select id={id} value={picked} options={options} onChange={pickById} fit />
			<PriceRows rows={listPrices(picked)} />
		</div>
	);
}

/**
 * A model's prices under its select: what each is for in grey at the start, the price after it,
 * the labels in a column as wide as the longest, the prices wrapping within theirs.
 */
function PriceRows({ rows }: { rows: PriceRow[] }) {
	return (
		<dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 pt-0.5 text-meta tabular-nums">
			{rows.map((row) => (
				<PriceItem key={row.label} row={row} />
			))}
		</dl>
	);
}

/** One price: what it is for, and the price. */
function PriceItem({ row }: { row: PriceRow }) {
	return (
		<>
			<dt className="text-mute">{row.label}</dt>
			<dd className="text-body">{row.value}</dd>
		</>
	);
}

// --- Summaries --------------------------------------------------------------------------

/**
 * The Claude that writes every stage's summaries for the recruiter (cost/summary.ts), opening on
 * Haiku, with its prices under it.
 *
 *   Summaries
 *   Every stage's, in English and Arabic, batched.
 *   Model
 *   [claude-haiku-5-5                       ⌄]
 *   Per M tokens            $0.10 in · $0.50 out
 */
function Summaries({ scenario, onChange }: Props) {
	return (
		<ControlCard title="Summaries" note="Every stage's, in English and Arabic, batched.">
			<ModelSelect
				label="Model"
				models={SUMMARY_MODELS}
				picked={scenario.summarizer}
				listPrices={listLlmPrices}
				onPick={(summarizer) => onChange(changeSetting(scenario, { summarizer }))}
			/>
		</ControlCard>
	);
}

// --- Company and market -----------------------------------------------------------------

/**
 * Who the company puts in each interview, which only moves what it saves, and our share of the
 * jobs posted each month: how many jobs the month's and the year's totals count.
 *
 *   10,700 jobs posted a month at 25% → 2,675 jobs
 *
 * The scenario holds the share and the field a whole percent: 0.25 shows 25.
 */
function Market({ scenario, outcome, onChange }: Props) {
	return (
		<ControlCard title="Company and market">
			<div className={SETTING_ROW}>
				<span className="truncate text-ui-label text-body">Seniors per interview</span>
				<Segments>
					{interviewerCounts.map((count) => (
						<Segment
							key={count}
							label={formatWhole(count)}
							pressed={count === scenario.interviewers}
							onPick={() => onChange(changeSetting(scenario, { interviewers: count }))}
						/>
					))}
				</Segments>
			</div>
			<p className="pb-1 text-meta text-mute">Only changes what the company saves.</p>
			<Setting
				label="Market share"
				suffix="%"
				value={Math.round(scenario.share * 100)}
				note={`${formatWhole(outcome.jobs)} of the ${formatWhole(jobsPostedPerMonth)} jobs posted a month.`}
				min={LIMITS.share.fewest}
				max={LIMITS.share.most}
				onChange={(percent) => onChange(changeSetting(scenario, { share: percent / 100 }))}
			/>
		</ControlCard>
	);
}
