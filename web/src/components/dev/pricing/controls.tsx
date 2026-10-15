"use client";

import { egp, exactEgp, percent, share, whole } from "@/components/dev/pricing/format";
import { Choice, Group, Setting } from "@/components/dev/pricing/parts";
import {
	type Counts,
	countsOf,
	isAllAt,
	LIMITS,
	mostOf,
	REACHED,
	type Reached,
	stageBefore,
	withAllMargins,
	withCount,
	withMargin,
	withSetting,
	withVoiceModel,
} from "@/components/dev/pricing/scenario";
import { Slider } from "@/components/landing/slider";
import type { JobStage } from "@/cost/calc";
import { callMinutes } from "@/cost/call";
import { applicantsPerJob, grossMargins, shares } from "@/cost/job";
import { jobsPostedPerMonth } from "@/cost/market";
import { interviewerCounts } from "@/cost/savings";
import type { Outcome, Scenario } from "@/cost/simulate";
import { LLM_MODELS, STT_MODELS, TTS_MODELS, VOICE_MODELS, type VoiceModels } from "@/cost/voice";

/**
 * The side panel: every control of the scenario, one group each, top to bottom in the order
 * a job runs (price, applicants, the call's length and voice models, who goes on) and then
 * the market.
 *
 * Every group takes the same three props: the scenario, what the model makes of it
 * (`outcome`, for the prices shown next to the margins) and `onChange`, called with the
 * whole new scenario. Each builds that scenario with a function from scenario.ts, so no
 * rule lives here.
 */

type Props = {
	scenario: Scenario;
	outcome: Outcome;
	onChange(scenario: Scenario): void;
};

/** Kept in view on wide screens while the numbers beside it move. */
export function Controls(props: Props) {
	return (
		<aside className="flex flex-col gap-6 rounded-md border border-hairline bg-canvas-elevated p-5 lg:sticky lg:top-6">
			<Margins {...props} />
			<Applicants {...props} />
			<CallLength {...props} />
			<Voice {...props} />
			<Reach {...props} />
			<Interviewers {...props} />
			<MarketShare {...props} />
		</aside>
	);
}

// --- Gross margin -----------------------------------------------------------------------

/** A preset for every stage at once, then a slider per stage. */
function Margins({ scenario, outcome, onChange }: Props) {
	return (
		<Group title="Gross margin" note="The share of our price we keep after paying vendors.">
			<div className="flex flex-wrap gap-2">
				{grossMargins.map((margin) => (
					<Choice
						key={margin}
						label={`All ${percent(margin)}`}
						pressed={isAllAt(scenario, margin)}
						onPick={() => onChange(withAllMargins(scenario, margin))}
					/>
				))}
			</div>
			{outcome.job.stages.map((stage, index) => (
				<StageMargin
					key={stage.name}
					stage={stage}
					onChange={(margin) => onChange(withMargin(scenario, index, margin))}
				/>
			))}
		</Group>
	);
}

/**
 * One stage's margin, with what a candidate costs us there and what we would charge.
 *
 *   Interview: 63%
 *   Costs 80.41 EGP, priced at 220 EGP per candidate
 */
function StageMargin({ stage, onChange }: { stage: JobStage; onChange(margin: number): void }) {
	return (
		<Setting
			label={`${stage.name}: ${percent(stage.grossMargin)}`}
			value={Math.round(stage.grossMargin * 100)}
			note={`Costs ${exactEgp(stage.costPerCandidateEgp)}, priced at ${egp(stage.pricePerCandidateEgp)} per candidate`}
			min={0}
			max={LIMITS.mostMarginPercent}
			onChange={(percentValue) => onChange(percentValue / 100)}
		/>
	);
}

// --- Applicants -------------------------------------------------------------------------

function Applicants({ scenario, onChange }: Props) {
	const set = (applicants: number) => onChange(withSetting(scenario, { applicants }));

	return (
		<Group
			title={`Applicants per job: ${whole(scenario.applicants)}`}
			note="Every applicant is screened."
		>
			<Slider
				label="Applicants per job"
				value={scenario.applicants}
				min={LIMITS.fewestApplicants}
				max={LIMITS.mostApplicants}
				step={LIMITS.applicantsStep}
				onChange={set}
			/>
			<div className="flex flex-wrap gap-2">
				{applicantsPerJob.map((count) => (
					<Choice
						key={count}
						label={whole(count)}
						pressed={count === scenario.applicants}
						onPick={() => set(count)}
					/>
				))}
			</div>
		</Group>
	);
}

// --- Screening call ---------------------------------------------------------------------

/**
 * How long the screening call runs. A longer call costs more per candidate (speech and voice
 * are billed by the minute), so its price moves at the same margin.
 */
function CallLength({ scenario, onChange }: Props) {
	return (
		<Group
			title="Screening call"
			note="A short call on the candidate's experience. Only those who pass it get the assessment."
		>
			<Setting
				label={`${scenario.callMinutes} minutes`}
				value={scenario.callMinutes}
				note={`From ${callMinutes.least} to ${callMinutes.most} minutes.`}
				min={callMinutes.least}
				max={callMinutes.most}
				onChange={(minutes) => onChange(withSetting(scenario, { callMinutes: minutes }))}
			/>
		</Group>
	);
}

// --- Voice models -----------------------------------------------------------------------

/**
 * The speech-to-text, LLM and text-to-speech both calls run on: one row of choices each,
 * every id in cost/voice.ts's lists, opening on the agent's own (VOICE_MODELS).
 */
function Voice({ scenario, onChange }: Props) {
	return (
		<Group
			title="Voice models"
			note={`Both calls run on these. The agent runs on ${VOICE_MODELS.stt}, ${VOICE_MODELS.llm} and ${VOICE_MODELS.tts}.`}
		>
			<VoiceSlot
				label="Speech-to-text"
				slot="stt"
				models={STT_MODELS}
				scenario={scenario}
				onChange={onChange}
			/>
			<VoiceSlot
				label="LLM"
				slot="llm"
				models={LLM_MODELS}
				scenario={scenario}
				onChange={onChange}
			/>
			<VoiceSlot
				label="Text-to-speech"
				slot="tts"
				models={TTS_MODELS}
				scenario={scenario}
				onChange={onChange}
			/>
		</Group>
	);
}

/** One slot's models, the one in the scenario pressed. */
function VoiceSlot<S extends keyof VoiceModels>({
	label,
	slot,
	models,
	scenario,
	onChange,
}: {
	label: string;
	slot: S;
	models: readonly VoiceModels[S][];
	scenario: Scenario;
	onChange(scenario: Scenario): void;
}) {
	return (
		<div className="flex flex-col gap-2">
			<span className="text-label-sm text-ink">{label}</span>
			<div className="flex flex-wrap gap-2">
				{models.map((model) => (
					<Choice
						key={model}
						label={model}
						pressed={scenario.voice[slot] === model}
						onPick={() => onChange(withVoiceModel(scenario, slot, model))}
					/>
				))}
			</div>
		</div>
	);
}

// --- Who goes on ------------------------------------------------------------------------

/** Each reached stage's label, and the word for its candidates in the next stage's note. */
const REACHED_WORDS: Record<Reached, { label: string; word: string }> = {
	called: { label: "Called", word: "called" },
	assessed: { label: "Assessed", word: "assessed" },
	interviewed: { label: "Interviewed", word: "interviewed" },
};

/**
 * How many applicants reach each stage after screening. Each stage holds at most the one
 * before it; scenario.ts brings the later ones down when an earlier one drops below them.
 */
function Reach({ scenario, onChange }: Props) {
	const counts = countsOf(scenario);
	const most = mostOf(scenario);

	return (
		<Group
			title="Who goes on"
			note={`Expected per job of ${whole(scenario.applicants)} applicants. The model expects ${percent(shares.called)} called, ${percent(shares.assessed)} assessed and ${percent(shares.interviewed)} interviewed.`}
		>
			{REACHED.map((stage) => (
				<ReachCount
					key={stage}
					stage={stage}
					counts={counts}
					most={most}
					applicants={scenario.applicants}
					onChange={(count) => onChange(withCount(scenario, stage, count))}
				/>
			))}
		</Group>
	);
}

function ReachCount({
	stage,
	counts,
	most,
	applicants,
	onChange,
}: {
	stage: Reached;
	counts: Counts;
	most: Counts;
	applicants: number;
	onChange(count: number): void;
}) {
	const count = counts[stage];
	return (
		<Setting
			label={`${REACHED_WORDS[stage].label}: ${whole(count)}`}
			value={count}
			note={reachNote({ stage, counts, applicants })}
			min={0}
			max={most[stage]}
			onChange={onChange}
		/>
	);
}

/**
 * A stage's count as a share of the stage before it (when that is not the applicants) and of
 * all applicants.
 *
 *   called 40 of 100      → "40% of applicants"
 *   assessed 20, called 40 → "50% of those called, 20% of applicants"
 *   interviewed 0, assessed 0 → "– of those assessed, 0% of applicants" (nothing to divide by)
 */
function reachNote({
	stage,
	counts,
	applicants,
}: {
	stage: Reached;
	counts: Counts;
	applicants: number;
}): string {
	const ofApplicants = `${share(counts[stage], applicants)} of applicants`;
	const before = stageBefore(stage);
	if (!before) return ofApplicants;
	const ofBefore = `${share(counts[stage], counts[before])} of those ${REACHED_WORDS[before].word}`;
	return `${ofBefore}, ${ofApplicants}`;
}

// --- Interviewers and market ------------------------------------------------------------

function Interviewers({ scenario, onChange }: Props) {
	return (
		<Group
			title="Seniors in each interview"
			note="Only changes what the company saves on interviews."
		>
			<div className="flex flex-wrap gap-2">
				{interviewerCounts.map((count) => (
					<Choice
						key={count}
						label={whole(count)}
						pressed={count === scenario.interviewers}
						onPick={() => onChange(withSetting(scenario, { interviewers: count }))}
					/>
				))}
			</div>
		</Group>
	);
}

/**
 * Our share of the jobs posted each month: how many jobs share the fixed bills, and how many
 * the month's totals count.
 *
 *   10,700 jobs posted a month at 25% → 2,675 jobs
 */
function MarketShare({ scenario, outcome, onChange }: Props) {
	return (
		<Group
			title={`Our share of the market: ${percent(scenario.goalShare)}`}
			note={`${whole(outcome.jobsPerMonth)} of the ${whole(jobsPostedPerMonth)} jobs posted a month. They share the fixed bills.`}
		>
			<Slider
				label="Our share of the market"
				value={Math.round(scenario.goalShare * 100)}
				min={1}
				max={100}
				onChange={(percentValue) =>
					onChange(withSetting(scenario, { goalShare: percentValue / 100 }))
				}
			/>
		</Group>
	);
}
