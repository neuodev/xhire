import { Section } from "@/components/common/section";
import { egp, exactEgp, percent, whole } from "@/components/dev/pricing/format";
import { Cell, HeadCell, RowLabel } from "@/components/dev/pricing/parts";
import type { JobStage } from "@/cost/calc";
import type { Outcome } from "@/cost/simulate";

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
						<TotalRow label="Overhead" cost={job.overheadEgp} revenue={0} />
						<TotalRow label="Total" cost={job.costEgp} revenue={job.revenueEgp} />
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
 *   Interview   5   56%   95.91 EGP   220 EGP   480 EGP   1,100 EGP
 *   (5 candidates × 95.91 = 480 cost; 5 × 220 = 1,100 revenue)
 */
function StageRow({ stage }: { stage: JobStage }) {
	return (
		<tr className="border-b border-hairline-soft">
			<RowLabel label={stage.name} />
			<Cell value={whole(stage.candidates)} />
			<Cell value={percent(stage.grossMargin)} />
			<Cell value={exactEgp(stage.costPerCandidateEgp)} />
			<Cell value={egp(stage.pricePerCandidateEgp)} />
			<Cell value={egp(stage.costEgp)} />
			<Cell value={egp(stage.revenueEgp)} />
		</tr>
	);
}

/** A row with only a cost and a revenue, under the stages' four other columns. */
function TotalRow({ label, cost, revenue }: { label: string; cost: number; revenue: number }) {
	return (
		<tr className="border-b border-hairline-soft last:border-0">
			<RowLabel label={label} />
			<td colSpan={4} />
			<Cell value={egp(cost)} />
			<Cell value={egp(revenue)} />
		</tr>
	);
}
