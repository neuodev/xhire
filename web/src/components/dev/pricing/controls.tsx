"use client";

import { egp, exactEgp, percent, share, whole } from "@/components/dev/pricing/format";
import { Choice, Group, Setting } from "@/components/dev/pricing/parts";
import {
	type Counts,
	countsOf,
	isAllAt,
	LIMITS,
	mostOf,
	type Reached,
	withAllMargins,
	withCall,
	withCount,
	withMargin,
	withSetting,
} from "@/components/dev/pricing/scenario";
import { Slider } from "@/components/landing/slider";
import type { JobStage } from "@/cost/calc";
import { callMinutes } from "@/cost/call";
import { applicantsPerJob, grossMargins, shares } from "@/cost/job";
import { jobsPostedPerMonth } from "@/cost/market";
import { interviewerCounts } from "@/cost/savings";
import type { Outcome, Scenario } from "@/cost/simulate";

// The side panel: every control of the scenario, one group each, top to bottom in the order
// a job runs (price, applicants, the call, who goes on) and then the market.
//
// Every group takes the same three props: the scenario, what the model makes of it
// (`outcome`, for the prices shown next to the margins) and `onChange`, called with the
// whole new scenario. Each builds that scenario with a function from scenario.ts.

type Props = {
	scenario: Scenario;
	outcome: Outcome;
	onChange(scenario: Scenario): void;
};

// Kept in view on wide screens while the numbers beside it move.
export function Controls(props: Props) {
	return (
		<aside className="flex flex-col gap-6 rounded-md border border-hairline bg-canvas-elevated p-5 lg:sticky lg:top-6">
			<Margins {...props} />
			<Applicants {...props} />
			<ScreeningCall {...props} />
			<Reach {...props} />
			<Interviewers {...props} />
			<MarketShare {...props} />
		</aside>
	);
}

// --- Gross margin -----------------------------------------------------------------------

// A preset for every stage at once, then a slider per stage the job has.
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

// One stage's margin, with what a candidate costs us there and what we would charge.
function StageMargin({ stage, onChange }: { stage: JobStage; onChange(margin: number): void }) {
	if (!stage.active) return null;

	return (
		<Setting
			label={`${stage.name}: ${percent(stage.grossMargin)}`}
			value={Math.round(stage.grossMargin * 100)}
			note={`Costs ${exactEgp(stage.costPerCandidateEgp)}, priced at ${egp(stage.pricePerCandidateEgp)} per candidate`}
			min={0}
			max={LIMITS.mostMarginPercent}
			onChange={(value) => onChange(value / 100)}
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

// Whether the job has a short call before the assessment, and, when it does, how long.
function ScreeningCall({ scenario, onChange }: Props) {
	const { call } = scenario;

	return (
		<Group
			title="Screening call"
			note="A short call on the candidate's experience. Only those who pass it get the assessment."
		>
			<div className="flex flex-wrap gap-2">
				<Choice
					label="Off"
					pressed={!call.on}
					onPick={() => onChange(withCall(scenario, { ...call, on: false }))}
				/>
				<Choice
					label="On"
					pressed={call.on}
					onPick={() => onChange(withCall(scenario, { ...call, on: true }))}
				/>
			</div>
			<CallLength scenario={scenario} onChange={onChange} />
		</Group>
	);
}

function CallLength({ scenario, onChange }: Pick<Props, "scenario" | "onChange">) {
	const { call } = scenario;
	if (!call.on) return null;

	return (
		<Setting
			label={`${call.minutes} minutes`}
			value={call.minutes}
			note={`From ${callMinutes.least} to ${callMinutes.most} minutes.`}
			min={callMinutes.least}
			max={callMinutes.most}
			onChange={(minutes) => onChange(withCall(scenario, { ...call, minutes }))}
		/>
	);
}

// --- Who goes on ------------------------------------------------------------------------

// How many applicants reach each stage after screening. Each stage holds at most the one
// before it; scenario.ts brings the later ones down when an earlier one drops below them.
function Reach({ scenario, onChange }: Props) {
	const counts = countsOf(scenario);
	const most = mostOf(scenario);
	const { applicants, call } = scenario;
	const rows: ReachRow[] = [
		{ stage: "called", label: "Called", shown: call.on, before: null },
		{
			stage: "assessed",
			label: "Assessed",
			shown: true,
			before: call.on ? { word: "called", stage: "called" } : null,
		},
		{
			stage: "interviewed",
			label: "Interviewed",
			shown: true,
			before: { word: "assessed", stage: "assessed" },
		},
	];

	return (
		<Group
			title="Who goes on"
			note={`Expected per job of ${whole(applicants)} applicants. The model expects ${percent(shares.called)} called (with a screening call), ${percent(shares.assessed)} assessed and ${percent(shares.interviewed)} interviewed.`}
		>
			{rows.map((row) => (
				<ReachCount
					key={row.stage}
					row={row}
					counts={counts}
					most={most}
					applicants={applicants}
					onChange={(count) => onChange(withCount(scenario, row.stage, count))}
				/>
			))}
		</Group>
	);
}

// One stage's count: whether it shows (the call only while on), and the stage before it,
// if any besides the applicants, for its note ("50% of those called").
type ReachRow = {
	stage: Reached;
	label: string;
	shown: boolean;
	before: { word: string; stage: Reached } | null;
};

function ReachCount({
	row,
	counts,
	most,
	applicants,
	onChange,
}: {
	row: ReachRow;
	counts: Counts;
	most: Counts;
	applicants: number;
	onChange(count: number): void;
}) {
	if (!row.shown) return null;

	const count = counts[row.stage];
	return (
		<Setting
			label={`${row.label}: ${whole(count)}`}
			value={count}
			note={reachNote({ count, row, counts, applicants })}
			min={0}
			max={most[row.stage]}
			onChange={onChange}
		/>
	);
}

// "20% of applicants", or "50% of those called, 20% of applicants".
function reachNote({
	count,
	row,
	counts,
	applicants,
}: {
	count: number;
	row: ReachRow;
	counts: Counts;
	applicants: number;
}): string {
	const ofApplicants = `${share(count, applicants)} of applicants`;
	if (!row.before) return ofApplicants;
	return `${share(count, counts[row.before.stage])} of those ${row.before.word}, ${ofApplicants}`;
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

// Our share of the jobs posted each month: how many jobs share the fixed bills, and how
// many the month's totals count.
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
				onChange={(value) => onChange(withSetting(scenario, { goalShare: value / 100 }))}
			/>
		</Group>
	);
}
