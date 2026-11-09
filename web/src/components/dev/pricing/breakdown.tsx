import { type Egp, egp as egpUnit } from "@xhire/common";

import { Section } from "@/components/common/section";
import { egp, exactEgp, percent, whole } from "@/components/dev/pricing/format";
import { Cell, HeadCell, RowLabel } from "@/components/dev/pricing/parts";
import type { JobStage } from "@/cost/calc";
import type { Outcome } from "@/cost/simulate";
import { candidates } from "@/cost/units";

/**
 * The scenario's job, one row per stage it has: candidates, margin, what one candidate
 * costs and pays, and the stage's totals. Then the fixed bills' share, and the job's total.
 */
export function Breakdown({ outcome }: { outcome: Outcome }) {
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
							<StageRow key={stage.name} stage={stage} />
						))}
						<TotalRow label="Overhead" cost={job.overhead} revenue={egpUnit.zero.units} />
						<TotalRow label="Total" cost={job.cost} revenue={job.revenue} />
					</tbody>
				</table>
			</div>
			<p className="text-body-sm text-mute">
				Overhead: the fixed monthly bills, split across the jobs we run in a month.
			</p>
		</Section>
	);
}

/**
 * One stage's row.
 *
 *   Interview   5   63%   80.41 EGP   220 EGP   402 EGP   1,100 EGP
 *   (5 candidates × 80.41 = 402 cost; 5 × 220 = 1,100 revenue)
 */
function StageRow({ stage }: { stage: JobStage }) {
	return (
		<tr className="border-b border-hairline-soft">
			<RowLabel label={stage.name} />
			<Cell value={whole(candidates.of(stage.candidates).toNumber())} />
			<Cell value={percent(stage.grossMargin)} />
			<Cell value={exactEgp(stage.costPerCandidate)} />
			<Cell value={egp(stage.pricePerCandidate)} />
			<Cell value={egp(stage.cost)} />
			<Cell value={egp(stage.revenue)} />
		</tr>
	);
}

/** A row with only a cost and a revenue, under the stages' four other columns. */
function TotalRow({ label, cost, revenue }: { label: string; cost: Egp; revenue: Egp }) {
	return (
		<tr className="border-b border-hairline-soft last:border-0">
			<RowLabel label={label} />
			<td colSpan={4} />
			<Cell value={egp(cost)} />
			<Cell value={egp(revenue)} />
		</tr>
	);
}
