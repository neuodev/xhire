import { Section } from "@/components/common/section";
import { egp, egpOverJobs, percent, share, whole } from "@/components/dev/pricing/format";
import { Cell, HeadCell, RowLabel } from "@/components/dev/pricing/parts";
import { withAllMargins } from "@/components/dev/pricing/scenario";
import type { JobStage } from "@/cost/calc";
import { grossMargins } from "@/cost/job";
import { type Outcome, type Scenario, simulate } from "@/cost/simulate";

/**
 * The scenario beside the same job with every stage at each preset margin (30%, 50%, 70%):
 * one column per pricing, one row per number. Everything but the margins is the scenario's,
 * so the columns differ only in price.
 */

/** A column: its heading and the model's numbers for that pricing. */
type Column = { title: string; outcome: Outcome };

/** A row: its label and how to read its number from a column's outcome. */
type Row = { label: string; value(outcome: Outcome): string };

export function Comparison({ scenario, outcome }: { scenario: Scenario; outcome: Outcome }) {
	const columns: Column[] = [
		...grossMargins.map((margin) => ({
			title: `All ${percent(margin)}`,
			outcome: simulate(withAllMargins(scenario, margin)),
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

function ComparisonRow({ row, columns }: { row: Row; columns: Column[] }) {
	return (
		<tr className="border-b border-hairline-soft last:border-0">
			<RowLabel label={row.label} />
			{columns.map((column) => (
				<Cell key={column.title} value={row.value(column.outcome)} />
			))}
		</tr>
	);
}

/**
 * A price per candidate for each stage, then the job's and the month's totals.
 *
 *   "Interview, per candidate" reads stage 3 of each column: 140, 195, 320 and 220 EGP
 *   across All 30%, All 50%, All 70% and Your mix
 */
function rowsFor(outcome: Outcome): Row[] {
	const stageRows = outcome.job.stages.map((stage, index) => ({
		label: `${stage.name}, per candidate`,
		value: (column: Outcome) => egp(stageAt(column, index).pricePerCandidate),
	}));
	return [...stageRows, ...TOTAL_ROWS];
}

/** The months a yearly total covers. */
const MONTHS_PER_YEAR = 12;

const TOTAL_ROWS: Row[] = [
	{ label: "Price per job", value: (outcome) => egp(outcome.job.revenue) },
	{ label: "Profit per job", value: (outcome) => egp(outcome.job.profit) },
	{ label: "Profit margin", value: (outcome) => percent(outcome.job.margin) },
	{ label: "Company's net saving", value: (outcome) => egp(outcome.netSaved) },
	{
		label: "Our price, of what it saves",
		value: (outcome) => share(outcome.job.revenue, outcome.savings.saved),
	},
	{
		label: "Revenue a month",
		value: (outcome) =>
			egpOverJobs({ amount: outcome.job.revenue, jobs: outcome.jobsPerMonth, months: 1 }),
	},
	{
		label: "Profit a month",
		value: (outcome) =>
			egpOverJobs({ amount: outcome.job.profit, jobs: outcome.jobsPerMonth, months: 1 }),
	},
	{
		label: "Profit a year",
		value: (outcome) =>
			egpOverJobs({
				amount: outcome.job.profit,
				jobs: outcome.jobsPerMonth,
				months: MONTHS_PER_YEAR,
			}),
	},
];

/** A column's stage at `index`: every pricing has the same stages in the same order. */
function stageAt(outcome: Outcome, index: number): JobStage {
	const stage = outcome.job.stages.at(index);
	if (!stage) throw new Error(`the job has no stage at ${index}`);
	return stage;
}
