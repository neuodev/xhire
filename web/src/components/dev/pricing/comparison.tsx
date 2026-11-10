import { Cell, HeadCell, Row, RowHead, Table } from "@/components/common/table";
import {
	formatEgp,
	formatEgpOverJobs,
	formatPercent,
	formatShare,
	formatWhole,
} from "@/components/dev/pricing/format";
import { Titled } from "@/components/dev/pricing/parts";
import { withAllMargins } from "@/components/dev/pricing/scenario";
import type { JobStage } from "@/cost/calc";
import { grossMargins } from "@/cost/job";
import type { Scenario } from "@/cost/scenario";
import { type Outcome, simulate } from "@/cost/simulate";

/**
 * The scenario beside the same job with every stage at each preset margin (30%, 50%, 70%):
 * one column per pricing, one row per number, in the shared table (common/table.tsx).
 * Everything but the margins is the scenario's, so the columns differ only in price.
 */

/** A column: its heading and the model's numbers for that pricing. */
type Column = { title: string; outcome: Outcome };

/** A number the table compares: its label and how to read it from a column's outcome. */
type Measure = { label: string; value(outcome: Outcome): string };

/** The comparison's table: a column per preset margin, then the scenario's own mix. */
export function Comparison({ scenario, outcome }: { scenario: Scenario; outcome: Outcome }) {
	const columns: Column[] = [
		...grossMargins.map((margin) => ({
			title: `All ${formatPercent(margin)}`,
			outcome: simulate(withAllMargins(scenario, margin)),
		})),
		{ title: "Your mix", outcome },
	];

	return (
		<Titled title="Margins side by side">
			<Table
				head={
					<>
						<HeadCell>{`${formatWhole(scenario.applicants)} applicants`}</HeadCell>
						{columns.map((column) => (
							<HeadCell key={column.title} end>
								{column.title}
							</HeadCell>
						))}
					</>
				}
			>
				{measuresFor(outcome).map((measure) => (
					<MeasureRow key={measure.label} measure={measure} columns={columns} />
				))}
			</Table>
		</Titled>
	);
}

/** One number across every column: "Price per job   4,100   4,540   …". */
function MeasureRow({ measure, columns }: { measure: Measure; columns: Column[] }) {
	return (
		<Row>
			<RowHead>{measure.label}</RowHead>
			{columns.map((column) => (
				<Cell key={column.title} align="end">
					{measure.value(column.outcome)}
				</Cell>
			))}
		</Row>
	);
}

/**
 * A price per candidate for each stage, then the job's and the month's totals.
 *
 *   "Interview, per candidate" reads stage 3 of each column: 140, 195, 320 and 220 EGP
 *   across All 30%, All 50%, All 70% and Your mix
 */
function measuresFor(outcome: Outcome): Measure[] {
	const stageMeasures = outcome.job.stages.map((stage, index) => ({
		label: `${stage.name}, per candidate`,
		value: (column: Outcome) => formatEgp(stageAt(column, index).pricePerCandidate),
	}));
	return [...stageMeasures, ...TOTAL_MEASURES];
}

/** The months a yearly total covers. */
const MONTHS_PER_YEAR = 12;

/** The job's and the month's totals, the same rows whatever the stages. */
const TOTAL_MEASURES: Measure[] = [
	{ label: "Price per job", value: (outcome) => formatEgp(outcome.job.revenue) },
	{ label: "Profit per job", value: (outcome) => formatEgp(outcome.job.profit) },
	{ label: "Profit margin", value: (outcome) => formatPercent(outcome.job.margin) },
	{ label: "Company's net saving", value: (outcome) => formatEgp(outcome.netSaved) },
	{
		label: "Our price, of what it saves",
		value: (outcome) => formatShare(outcome.job.revenue, outcome.savings.saved),
	},
	{
		label: "Revenue a month",
		value: (outcome) =>
			formatEgpOverJobs({ amount: outcome.job.revenue, jobs: outcome.jobsPerMonth, months: 1 }),
	},
	{
		label: "Profit a month",
		value: (outcome) =>
			formatEgpOverJobs({ amount: outcome.job.profit, jobs: outcome.jobsPerMonth, months: 1 }),
	},
	{
		label: "Profit a year",
		value: (outcome) =>
			formatEgpOverJobs({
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
