import { Cell, HeadCell, Row, RowHead, Table } from "@/components/common/table";
import { formatEgp, formatShare, formatWhole } from "@/components/dev/pricing/format";
import { Bar, Titled } from "@/components/dev/pricing/parts";
import type { Outcome } from "@/cost/simulate";
import { hours } from "@/cost/units";

/**
 * What the company's own people would cost for the same job (cost/savings.ts lists the work),
 * what it pays us instead, and what it keeps, in the shared table (common/table.tsx); then the
 * bar of how much of the saving we take.
 *
 *   their time 15,454 EGP, our price 6,200 EGP → net saving 9,254 EGP, the bar 40% full
 */
export function Savings({ outcome }: { outcome: Outcome }) {
	const lines = [
		{
			label: "Recruiter hours",
			value: formatWhole(hours.of(outcome.savings.hours.recruiter).toNumber()),
		},
		{
			label: "Senior hours",
			value: formatWhole(hours.of(outcome.savings.hours.senior).toNumber()),
		},
		{ label: "Their time costs", value: formatEgp(outcome.savings.saved) },
		{ label: "Our price", value: formatEgp(outcome.job.revenue) },
	];

	return (
		<Titled title="What the company saves">
			<Table
				head={
					<>
						<HeadCell>One job</HeadCell>
						<HeadCell end>Amount</HeadCell>
					</>
				}
			>
				{lines.map((line) => (
					<Line key={line.label} label={line.label} value={line.value} />
				))}
				<Row tone="total">
					<RowHead>Net saving</RowHead>
					<Cell align="end">{formatEgp(outcome.net)}</Cell>
				</Row>
			</Table>
			<Bar part={outcome.job.revenue} whole={outcome.savings.saved} />
			<p className="text-meta text-mute">
				Our price takes {formatShare(outcome.job.revenue, outcome.savings.saved)} of what the
				company saves; it keeps the rest.
			</p>
		</Titled>
	);
}

/** One number of the saving: its label, then the number at the row's end. */
function Line({ label, value }: { label: string; value: string }) {
	return (
		<Row>
			<RowHead>{label}</RowHead>
			<Cell align="end">{value}</Cell>
		</Row>
	);
}
