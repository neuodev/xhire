import { type Egp, egp } from "@xhire/common";

import { Cell, HeadCell, Row, RowHead, Table } from "@/components/common/table";
import {
	formatEgp,
	formatExactEgp,
	formatPercent,
	formatShare,
	formatWhole,
} from "@/components/dev/pricing/format";
import { Titled } from "@/components/dev/pricing/parts";
import type { JobStage } from "@/cost/calc";
import type { Outcome } from "@/cost/simulate";
import { candidates } from "@/cost/units";

/** The stages' columns the total row leaves empty: candidates, margin, cost and price each. */
const PER_CANDIDATE_COLUMNS = 4;

/** The job's cost, revenue and profit, which every row's are a share of. */
type Totals = { cost: Egp; revenue: Egp; profit: Egp };

/**
 * The scenario's job, one row per stage it has: candidates, margin, what one candidate costs and
 * pays, and the stage's totals: cost, revenue and the profit between them, each with its share of
 * the job's. Then the job's total, in the shared table (common/table.tsx).
 *
 *   Assessment review … 77 EGP 4%   240 EGP 4%   163 EGP 4%
 *   (163 of the job's 4,223 EGP profit → 4%)
 */
export function Breakdown({ outcome }: { outcome: Outcome }) {
	const totals: Totals = {
		cost: outcome.job.cost,
		revenue: outcome.job.revenue,
		profit: outcome.job.profit,
	};

	return (
		<Titled title="One job, stage by stage">
			<Table
				head={
					<>
						<HeadCell>Stage</HeadCell>
						<HeadCell end>Candidates</HeadCell>
						<HeadCell end>Margin</HeadCell>
						<HeadCell end>Cost each</HeadCell>
						<HeadCell end>Price each</HeadCell>
						<HeadCell end>Cost</HeadCell>
						<HeadCell end>Revenue</HeadCell>
						<HeadCell end>Profit</HeadCell>
					</>
				}
			>
				{outcome.job.stages.map((stage) => (
					<StageRow key={stage.name} stage={stage} totals={totals} />
				))}
				<TotalRow totals={totals} />
			</Table>
		</Titled>
	);
}

/**
 * One stage's row, its totals each with their share of the job's.
 *
 *   Technical interview   5   63%   80.41 EGP   220 EGP   402 EGP 27%   1,100 EGP 17%   698 EGP 14%
 *   (5 candidates × 80.41 = 402 cost; 5 × 220 = 1,100 revenue; 1,100 − 402 = 698 profit)
 */
function StageRow({ stage, totals }: { stage: JobStage; totals: Totals }) {
	const profit = computeProfit({ cost: stage.cost, revenue: stage.revenue });
	return (
		<Row>
			<RowHead>{stage.name}</RowHead>
			<Cell align="end">{formatWhole(candidates.of(stage.candidates).toNumber())}</Cell>
			<Cell align="end">{formatPercent(stage.margin)}</Cell>
			<Cell align="end">{formatExactEgp(stage.candidate.cost)}</Cell>
			<Cell align="end">{formatEgp(stage.candidate.price)}</Cell>
			<AmountCell amount={stage.cost} of={totals.cost} />
			<AmountCell amount={stage.revenue} of={totals.revenue} />
			<AmountCell amount={profit} of={totals.profit} />
		</Row>
	);
}

/**
 * Computes what a stage keeps: its revenue less its cost, below 0 for a loss.
 *   revenue 1,100, cost 402 → 698;  revenue 50, cost 53 → −3
 */
function computeProfit({ cost, revenue }: { cost: Egp; revenue: Egp }): Egp {
	return egp.of(revenue).minus(egp.of(cost)).units;
}

/**
 * The job's total: its cost, revenue and profit, its label across the stages' per-candidate
 * columns, in the total's tone, as amounts alone.
 */
function TotalRow({ totals }: { totals: Totals }) {
	return (
		<Row tone="total">
			<RowHead span={1 + PER_CANDIDATE_COLUMNS}>Total</RowHead>
			<AmountCell amount={totals.cost} />
			<AmountCell amount={totals.revenue} />
			<AmountCell amount={totals.profit} />
		</Row>
	);
}

/**
 * An amount, then in grey its share of the job's total of its column; the amount alone for the
 * total itself (`of` left out).
 *   163 EGP of 4,223 → "163 EGP  4%";  the total → "4,223 EGP"
 */
function AmountCell({ amount, of }: { amount: Egp; of?: Egp }) {
	return (
		<Cell align="end">
			{formatEgp(amount)}
			<ShareOf amount={amount} of={of} />
		</Cell>
	);
}

/** An amount's share of a total, in grey after it; nothing without a total. */
function ShareOf({ amount, of }: { amount: Egp; of: Egp | undefined }) {
	if (of === undefined) return null;
	return <span className="ms-2 inline-block w-10 text-mute">{formatShare(amount, of)}</span>;
}
