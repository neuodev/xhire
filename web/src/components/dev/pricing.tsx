"use client";

import { DirectionProvider } from "@base-ui/react/direction-provider";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/common/button";
import { Section } from "@/components/common/section";
import { Slider } from "@/components/landing/slider";
import { type LineItem, type Stage, stageCostEgp, toEgp } from "@/cost/calc";
import { callMinutes } from "@/cost/call";
import {
	applicantsPerJob,
	type Call,
	call,
	funnel,
	grossMargins,
	type Shares,
	shares,
} from "@/cost/job";
import { goalShare, jobsPostedPerMonth } from "@/cost/market";
import { currency } from "@/cost/rates";
import { interviewerCounts } from "@/cost/savings";
import { type Outcome, type Scenario, simulate } from "@/cost/simulate";

// The pricing simulator at /dev/pricing (development only). The controls on the side set a
// gross margin per stage, the applicants per job, whether a short screening call comes
// before the assessment and how long it runs, how many applicants are called, assessed and
// interviewed, the seniors per interview and our share of the market. The page recomputes
// the job, the company's saving and our month from the cost model as they move, and sets
// the scenario beside the model's preset margins. A stage the job does not have (the call,
// while off) stays out of view. Ours alone, so English only and left to right whatever the
// locale.

const MOST_MARGIN = 90;
const FEWEST_APPLICANTS = 20;
const MOST_APPLICANTS = 500;

const START: Scenario = {
	grossMargins: funnel.map(() => last(grossMargins, "gross margin")),
	applicants: first(applicantsPerJob, "applicant count"),
	shares,
	call,
	interviewers: first(interviewerCounts, "interviewer count"),
	goalShare,
};

type JobStage = Outcome["job"]["stages"][number];

export function Pricing() {
	const [scenario, setScenario] = useState(START);
	const outcome = simulate(scenario);

	return (
		<DirectionProvider direction="ltr">
			<div
				dir="ltr"
				lang="en"
				className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6"
			>
				<Header />
				<div className="grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
					<Controls scenario={scenario} outcome={outcome} onChange={setScenario} />
					<div className="flex min-w-0 flex-col gap-6">
						<Summary outcome={outcome} />
						<Comparison scenario={scenario} outcome={outcome} />
						<Breakdown outcome={outcome} />
						<Savings outcome={outcome} />
						<Costs outcome={outcome} />
					</div>
				</div>
			</div>
		</DirectionProvider>
	);
}

function Header() {
	return (
		<header className="flex flex-col gap-2">
			<p className="text-mono-eyebrow text-mute">Development only</p>
			<h1 className="text-heading-lg text-ink">Pricing simulator</h1>
			<p className="max-w-3xl text-body-md text-body">
				Try prices against the cost model in web/src/cost. Costs come from the model as it stands;
				change an assumption there and this page reloads with it. 1 USD = {currency.usdToEgp} EGP
				plus a {percent(currency.cardFxFee)} card fee, so {exactEgp(toEgp(1))}.
			</p>
		</header>
	);
}

// The scenario's controls, kept in view on wide screens while the numbers beside them move.
function Controls({
	scenario,
	outcome,
	onChange,
}: {
	scenario: Scenario;
	outcome: Outcome;
	onChange(scenario: Scenario): void;
}) {
	const set = (change: Partial<Scenario>) => onChange({ ...scenario, ...change });
	// Turning the call on calls at least everyone who is assessed: only they pass it.
	const setCall = (next: Call) =>
		set({
			call: next,
			shares: {
				...scenario.shares,
				called: Math.max(scenario.shares.called, scenario.shares.assessed),
			},
		});

	return (
		<aside className="flex flex-col gap-6 rounded-md border border-hairline bg-canvas-elevated p-5 lg:sticky lg:top-6">
			<Margins
				scenario={scenario}
				outcome={outcome}
				onChange={(margins) => set({ grossMargins: margins })}
			/>
			<Applicants value={scenario.applicants} onChange={(applicants) => set({ applicants })} />
			<ScreeningCall value={scenario.call} onChange={setCall} />
			<Reach
				applicants={scenario.applicants}
				shares={scenario.shares}
				call={scenario.call}
				onChange={(next) => set({ shares: next })}
			/>
			<Interviewers
				value={scenario.interviewers}
				onChange={(interviewers) => set({ interviewers })}
			/>
			<MarketShare
				value={scenario.goalShare}
				jobsPerMonth={outcome.jobsPerMonth}
				onChange={(share) => set({ goalShare: share })}
			/>
		</aside>
	);
}

function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-col gap-0.5">
				<h2 className="text-label-sm text-ink">{title}</h2>
				<p className="text-body-sm text-mute">{note}</p>
			</div>
			{children}
		</div>
	);
}

// A toggle among a few values: a margin preset, an applicant count, an interviewer count.
function Choice({ label, pressed, onPick }: { label: string; pressed: boolean; onPick(): void }) {
	return (
		<Button
			variant="ghost"
			aria-pressed={pressed}
			className="border border-hairline tabular-nums"
			onClick={onPick}
		>
			{label}
		</Button>
	);
}

function Margins({
	scenario,
	outcome,
	onChange,
}: {
	scenario: Scenario;
	outcome: Outcome;
	onChange(grossMargins: number[]): void;
}) {
	const setStage = (index: number, margin: number) =>
		onChange(scenario.grossMargins.map((current, at) => (at === index ? margin : current)));

	return (
		<Group title="Gross margin" note="The share of our price we keep after paying vendors.">
			<div className="flex flex-wrap gap-2">
				{grossMargins.map((margin) => (
					<Choice
						key={margin}
						label={`All ${percent(margin)}`}
						pressed={scenario.grossMargins.every((current) => current === margin)}
						onPick={() => onChange(funnel.map(() => margin))}
					/>
				))}
			</div>
			{outcome.job.stages.map((stage, index) => (
				<StageMargin
					key={stage.name}
					stage={stage}
					onChange={(margin) => setStage(index, margin)}
				/>
			))}
		</Group>
	);
}

function StageMargin({ stage, onChange }: { stage: JobStage; onChange(margin: number): void }) {
	if (!stage.active) return null;

	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-baseline justify-between gap-3">
				<span className="text-label-sm text-ink">{stage.name}</span>
				<span className="text-label-sm text-ink tabular-nums">{percent(stage.grossMargin)}</span>
			</div>
			<Slider
				label={`${stage.name} gross margin`}
				value={Math.round(stage.grossMargin * 100)}
				min={0}
				max={MOST_MARGIN}
				onChange={(value) => onChange(value / 100)}
			/>
			<p className="text-body-sm text-mute tabular-nums">
				Costs {exactEgp(stage.costPerCandidateEgp)}, priced at {egp(stage.pricePerCandidateEgp)} per
				candidate
			</p>
		</div>
	);
}

function Applicants({ value, onChange }: { value: number; onChange(value: number): void }) {
	return (
		<Group title={`Applicants per job: ${whole(value)}`} note="Every applicant is screened.">
			<Slider
				label="Applicants per job"
				value={value}
				min={FEWEST_APPLICANTS}
				max={MOST_APPLICANTS}
				step={10}
				onChange={onChange}
			/>
			<div className="flex flex-wrap gap-2">
				{applicantsPerJob.map((count) => (
					<Choice
						key={count}
						label={whole(count)}
						pressed={count === value}
						onPick={() => onChange(count)}
					/>
				))}
			</div>
		</Group>
	);
}

// Whether the job has a short screening call before the assessment, and how long it runs.
function ScreeningCall({ value, onChange }: { value: Call; onChange(call: Call): void }) {
	return (
		<Group
			title="Screening call"
			note="A short call on the candidate's experience. Only those who pass it get the assessment."
		>
			<div className="flex flex-wrap gap-2">
				<Choice label="Off" pressed={!value.on} onPick={() => onChange({ ...value, on: false })} />
				<Choice label="On" pressed={value.on} onPick={() => onChange({ ...value, on: true })} />
			</div>
			<CallLength value={value} onChange={onChange} />
		</Group>
	);
}

function CallLength({ value, onChange }: { value: Call; onChange(call: Call): void }) {
	if (!value.on) return null;

	return (
		<div className="flex flex-col gap-1">
			<span className="text-label-sm text-ink tabular-nums">{`${value.minutes} minutes`}</span>
			<Slider
				label="Screening call length in minutes"
				value={value.minutes}
				min={callMinutes.least}
				max={callMinutes.most}
				onChange={(minutes) => onChange({ ...value, minutes })}
			/>
		</div>
	);
}

// How many of a job's applicants are called (with a screening call), assessed and
// interviewed, set as counts and kept as shares, so they scale when the applicants change.
// Each takes at most the one before it; lowering one brings the later ones down with it.
function Reach({
	applicants,
	shares: current,
	call: { on },
	onChange,
}: {
	applicants: number;
	shares: Shares;
	call: Call;
	onChange(shares: Shares): void;
}) {
	const called = Math.round(applicants * current.called);
	const assessed = Math.round(applicants * current.assessed);
	const interviewed = Math.round(applicants * current.interviewed);
	// Without a call, the assessed come straight from the applicants.
	const assessable = on ? called : applicants;
	const setCalled = (count: number) =>
		onChange({
			called: count / applicants,
			assessed: Math.min(assessed, count) / applicants,
			interviewed: Math.min(interviewed, count) / applicants,
		});
	const setAssessed = (count: number) =>
		onChange({
			...current,
			assessed: count / applicants,
			interviewed: Math.min(interviewed, count) / applicants,
		});

	return (
		<Group
			title="Who goes on"
			note={`Expected per job of ${whole(applicants)} applicants. The model expects ${percent(shares.called)} called (with a screening call), ${percent(shares.assessed)} assessed and ${percent(shares.interviewed)} interviewed.`}
		>
			<Called on={on} called={called} applicants={applicants} onChange={setCalled} />
			<Count
				label={`Assessed: ${whole(assessed)}`}
				note={assessedNote({ on, assessed, called, applicants })}
				value={assessed}
				max={assessable}
				onChange={setAssessed}
			/>
			<Count
				label={`Interviewed: ${whole(interviewed)}`}
				note={`${share(interviewed, assessed)} of those assessed, ${share(interviewed, applicants)} of applicants`}
				value={interviewed}
				max={assessed}
				onChange={(count) => onChange({ ...current, interviewed: count / applicants })}
			/>
		</Group>
	);
}

// How many applicants get the screening call, while the job has one.
function Called({
	on,
	called,
	applicants,
	onChange,
}: {
	on: boolean;
	called: number;
	applicants: number;
	onChange(count: number): void;
}) {
	if (!on) return null;

	return (
		<Count
			label={`Called: ${whole(called)}`}
			note={`${share(called, applicants)} of applicants`}
			value={called}
			max={applicants}
			onChange={onChange}
		/>
	);
}

function assessedNote({
	on,
	assessed,
	called,
	applicants,
}: {
	on: boolean;
	assessed: number;
	called: number;
	applicants: number;
}): string {
	const ofApplicants = `${share(assessed, applicants)} of applicants`;
	if (!on) return ofApplicants;
	return `${share(assessed, called)} of those called, ${ofApplicants}`;
}

function Count({
	label,
	note,
	value,
	max,
	onChange,
}: {
	label: string;
	note: string;
	value: number;
	max: number;
	onChange(value: number): void;
}) {
	return (
		<div className="flex flex-col gap-1">
			<span className="text-label-sm text-ink tabular-nums">{label}</span>
			<Slider label={label} value={value} min={0} max={max} onChange={onChange} />
			<p className="text-body-sm text-mute tabular-nums">{note}</p>
		</div>
	);
}

function Interviewers({ value, onChange }: { value: number; onChange(value: number): void }) {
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
						pressed={count === value}
						onPick={() => onChange(count)}
					/>
				))}
			</div>
		</Group>
	);
}

function MarketShare({
	value,
	jobsPerMonth,
	onChange,
}: {
	value: number;
	jobsPerMonth: number;
	onChange(value: number): void;
}) {
	return (
		<Group
			title={`Our share of the market: ${percent(value)}`}
			note={`${whole(jobsPerMonth)} of the ${whole(jobsPostedPerMonth)} jobs posted a month. They share the fixed bills.`}
		>
			<Slider
				label="Our share of the market"
				value={Math.round(value * 100)}
				min={1}
				max={100}
				onChange={(next) => onChange(next / 100)}
			/>
		</Group>
	);
}

// The scenario's headline numbers for one job.
function Summary({ outcome }: { outcome: Outcome }) {
	const { job, savings, netSavedEgp } = outcome;
	const tiles = [
		{
			label: "Price per job",
			value: egp(job.revenueEgp),
			note: `${whole(job.applicants)} applicants`,
		},
		{
			label: "Our cost per job",
			value: egp(job.costEgp),
			note: `${share(job.costEgp, job.revenueEgp)} of the price`,
		},
		{
			label: "Profit per job",
			value: egp(job.profitEgp),
			note: `${percent(job.margin)} of the price`,
		},
		{
			label: "Company's net saving",
			value: egp(netSavedEgp),
			note: `We take ${share(job.revenueEgp, savings.savedEgp)} of the ${egp(savings.savedEgp)} it saves`,
		},
	];

	return (
		<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
			{tiles.map((tile) => (
				<Tile key={tile.label} label={tile.label} value={tile.value} note={tile.note} />
			))}
		</div>
	);
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
	return (
		<div className="flex flex-col gap-1 rounded-md border border-hairline bg-canvas-elevated p-5">
			<p className="text-mono-eyebrow text-mute">{label}</p>
			<p className="text-heading-lg text-ink tabular-nums">{value}</p>
			<p className="text-body-sm text-body">{note}</p>
		</div>
	);
}

type Column = { title: string; outcome: Outcome };
type Row = { label: string; value(outcome: Outcome): string };

// The comparison's rows: a price per candidate for each stage the job has, then the job's
// and the month's totals.
function rowsFor(outcome: Outcome): Row[] {
	const stageRows = outcome.job.stages.flatMap((stage, index) => {
		if (!stage.active) return [];
		return [
			{
				label: `${stage.name}, per candidate`,
				value: (column: Outcome) => egp(stageAt(column, index).pricePerCandidateEgp),
			},
		];
	});
	return [...stageRows, ...TOTAL_ROWS];
}

const TOTAL_ROWS: Row[] = [
	{ label: "Price per job", value: (outcome) => egp(outcome.job.revenueEgp) },
	{ label: "Profit per job", value: (outcome) => egp(outcome.job.profitEgp) },
	{ label: "Profit margin", value: (outcome) => percent(outcome.job.margin) },
	{ label: "Company's net saving", value: (outcome) => egp(outcome.netSavedEgp) },
	{
		label: "Our price, of what it saves",
		value: (outcome) => share(outcome.job.revenueEgp, outcome.savings.savedEgp),
	},
	{
		label: "Revenue a month",
		value: (outcome) => egp(outcome.job.revenueEgp * outcome.jobsPerMonth),
	},
	{
		label: "Profit a month",
		value: (outcome) => egp(outcome.job.profitEgp * outcome.jobsPerMonth),
	},
	{
		label: "Profit a year",
		value: (outcome) => egp(outcome.job.profitEgp * outcome.jobsPerMonth * 12),
	},
];

// The scenario beside the same job with every stage at each preset margin.
function Comparison({ scenario, outcome }: { scenario: Scenario; outcome: Outcome }) {
	const columns: Column[] = [
		...grossMargins.map((margin) => ({
			title: `All ${percent(margin)}`,
			outcome: simulate({ ...scenario, grossMargins: funnel.map(() => margin) }),
		})),
		{ title: "Your mix", outcome },
	];

	return (
		<Section title="Margins side by side">
			<div className="overflow-x-auto">
				<table className="w-full text-body-md tabular-nums">
					<thead>
						<tr className="border-b border-hairline text-label-sm text-mute">
							<th className="py-2 pe-4 text-start font-medium">
								{`${whole(scenario.applicants)} applicants`}
							</th>
							{columns.map((column) => (
								<HeadCell key={column.title} title={column.title} />
							))}
						</tr>
					</thead>
					<tbody>
						{rowsFor(outcome).map((row) => (
							<ComparisonRow key={row.label} row={row} columns={columns} />
						))}
					</tbody>
				</table>
			</div>
		</Section>
	);
}

function HeadCell({ title }: { title: string }) {
	return <th className="py-2 ps-4 text-end font-medium whitespace-nowrap">{title}</th>;
}

function ComparisonRow({ row, columns }: { row: Row; columns: Column[] }) {
	return (
		<tr className="border-b border-hairline-soft last:border-0">
			<th className="py-2 pe-4 text-start font-normal text-body whitespace-nowrap">{row.label}</th>
			{columns.map((column) => (
				<Cell key={column.title} value={row.value(column.outcome)} />
			))}
		</tr>
	);
}

function Cell({ value }: { value: string }) {
	return <td className="py-2 ps-4 text-end text-ink whitespace-nowrap">{value}</td>;
}

// The scenario's job, stage by stage.
function Breakdown({ outcome }: { outcome: Outcome }) {
	const { job } = outcome;

	return (
		<Section title="One job, stage by stage">
			<div className="overflow-x-auto">
				<table className="w-full text-body-md tabular-nums">
					<thead>
						<tr className="border-b border-hairline text-label-sm text-mute">
							<th className="py-2 pe-4 text-start font-medium">Stage</th>
							<HeadCell title="Candidates" />
							<HeadCell title="Margin" />
							<HeadCell title="Cost each" />
							<HeadCell title="Price each" />
							<HeadCell title="Cost" />
							<HeadCell title="Revenue" />
						</tr>
					</thead>
					<tbody>
						{job.stages.map((stage) => (
							<BreakdownRow key={stage.name} stage={stage} />
						))}
						<SumRow label="Overhead" cost={job.overheadEgp} revenue={0} />
						<SumRow label="Total" cost={job.costEgp} revenue={job.revenueEgp} />
					</tbody>
				</table>
			</div>
			<p className="text-body-sm text-mute">
				Overhead: the fixed monthly bills, split across the jobs we run in a month.
			</p>
		</Section>
	);
}

function BreakdownRow({ stage }: { stage: JobStage }) {
	if (!stage.active) return null;

	return (
		<tr className="border-b border-hairline-soft">
			<th className="py-2 pe-4 text-start font-normal text-body">{stage.name}</th>
			<Cell value={whole(stage.candidates)} />
			<Cell value={percent(stage.grossMargin)} />
			<Cell value={exactEgp(stage.costPerCandidateEgp)} />
			<Cell value={egp(stage.pricePerCandidateEgp)} />
			<Cell value={egp(stage.costEgp)} />
			<Cell value={egp(stage.revenueEgp)} />
		</tr>
	);
}

function SumRow({ label, cost, revenue }: { label: string; cost: number; revenue: number }) {
	return (
		<tr className="border-b border-hairline-soft last:border-0">
			<th className="py-2 pe-4 text-start font-normal text-body">{label}</th>
			<td colSpan={4} />
			<Cell value={egp(cost)} />
			<Cell value={egp(revenue)} />
		</tr>
	);
}

// What the company's own people would cost for the same job, and how much of it we take.
function Savings({ outcome }: { outcome: Outcome }) {
	const { job, savings, netSavedEgp } = outcome;
	const lines = [
		{ label: "Recruiter hours", value: whole(savings.recruiterHours) },
		{ label: "Senior hours", value: whole(savings.seniorHours) },
		{ label: "Their time costs", value: egp(savings.savedEgp) },
		{ label: "Our price", value: egp(job.revenueEgp) },
		{ label: "Net saving", value: egp(netSavedEgp) },
	];

	return (
		<Section title="What the company saves">
			<dl className="grid gap-x-6 gap-y-2 text-body-md tabular-nums sm:grid-cols-2">
				{lines.map((line) => (
					<Line key={line.label} label={line.label} value={line.value} />
				))}
			</dl>
			<Bar part={job.revenueEgp} whole={savings.savedEgp} />
			<p className="text-body-sm text-mute">
				Dark: our price. The rest: what the company keeps of what it saves.
			</p>
		</Section>
	);
}

function Line({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex justify-between gap-4 border-b border-hairline-soft py-1">
			<dt className="text-body">{label}</dt>
			<dd className="text-ink">{value}</dd>
		</div>
	);
}

// `part` as a share of `whole`, filled from the start side; full when it is more.
function Bar({ part, whole: total }: { part: number; whole: number }) {
	const filled = total > 0 ? Math.min(1, part / total) : 1;
	return (
		<div className="h-2 w-full overflow-hidden rounded-pill bg-hairline">
			<div className="h-full rounded-pill bg-ink" style={{ width: `${filled * 100}%` }} />
		</div>
	);
}

// What each stage the job has costs us per candidate, item by item, straight from the model
// (the screening call at the length set).
function Costs({ outcome }: { outcome: Outcome }) {
	return (
		<div className="flex flex-col gap-6">
			{outcome.funnel.map(({ stage, active }) => (
				<StageCosts key={stage.name} stage={stage} active={active} />
			))}
		</div>
	);
}

function StageCosts({ stage, active }: { stage: Stage; active: boolean }) {
	if (!active) return null;

	const totalEgp = stageCostEgp(stage);
	return (
		<Section title={`${stage.name}: ${exactEgp(totalEgp)} per candidate`}>
			<ul className="flex flex-col">
				{stage.items.map((item) => (
					<Item key={item.name} item={item} totalEgp={totalEgp} />
				))}
			</ul>
		</Section>
	);
}

function Item({ item, totalEgp }: { item: LineItem; totalEgp: number }) {
	const egpCost = toEgp(item.usd);
	return (
		<li className="flex flex-col gap-1.5 border-b border-hairline-soft py-3 last:border-0">
			<div className="flex items-baseline justify-between gap-4">
				<span className="text-label-sm text-ink">{item.name}</span>
				<span className="text-body-md text-ink tabular-nums">
					{exactEgp(egpCost)} · {share(egpCost, totalEgp)}
				</span>
			</div>
			<p className="text-body-sm text-body">{item.why}</p>
			<p className="font-mono text-body-sm text-mute">{item.detail}</p>
			<Bar part={egpCost} whole={totalEgp} />
		</li>
	);
}

function stageAt(outcome: Outcome, index: number): JobStage {
	const stage = outcome.job.stages.at(index);
	if (!stage) throw new Error(`the job has no stage at ${index}`);
	return stage;
}

function first<T>(list: T[], what: string): T {
	const value = list.at(0);
	if (value === undefined) throw new Error(`the cost model lists no ${what}`);
	return value;
}

function last<T>(list: T[], what: string): T {
	const value = list.at(-1);
	if (value === undefined) throw new Error(`the cost model lists no ${what}`);
	return value;
}

// Western digits with thousands separators, as everywhere in the product.
const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const twoDecimals = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

function whole(value: number): string {
	return wholeNumber.format(value);
}

function egp(value: number): string {
	return `${wholeNumber.format(value)} EGP`;
}

function exactEgp(value: number): string {
	return `${twoDecimals.format(value)} EGP`;
}

function percent(value: number): string {
	return `${Math.round(value * 100)}%`;
}

// `part` as a percentage of `total`, or a dash when there is no total to divide by.
function share(part: number, total: number): string {
	if (total === 0) return "–";
	return percent(part / total);
}
