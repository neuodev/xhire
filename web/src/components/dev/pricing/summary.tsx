import {
	formatEgp,
	formatPercent,
	formatShare,
	formatWhole,
} from "@/components/dev/pricing/format";
import type { JobEconomics } from "@/cost/calc";
import type { Outcome } from "@/cost/simulate";
import { candidates } from "@/cost/units";

/**
 * The scenario's four headline numbers for one job: what the company pays, what it costs us,
 * what we keep, and what the company is left with of what it saves. One card, as a settings card
 * is drawn (10px corners, bg-card, a 0.5px ring), its four numbers side by side and apart by
 * 0.5px lines of the ring's colour; two by two on a narrower screen.
 *
 *   Price per job      │ Our cost per job │ Profit per job   │ Company's net saving
 *   4,910 EGP          │ 1,540 EGP        │ 3,370 EGP        │ 8,805 EGP
 *   100/40/20/5 pipeline │ 31% of the price │ 69% of the price │ We take 36% of 13,715 EGP
 */
export function Summary({ outcome }: { outcome: Outcome }) {
	const tiles = [
		{
			label: "Price per job",
			value: formatEgp(outcome.job.revenue),
			note: `${pipelineOf(outcome.job)} pipeline`,
		},
		{
			label: "Our cost per job",
			value: formatEgp(outcome.job.cost),
			note: `${formatShare(outcome.job.cost, outcome.job.revenue)} of the price`,
		},
		{
			label: "Profit per job",
			value: formatEgp(outcome.job.profit),
			note: `${formatPercent(outcome.job.margin)} of the price`,
		},
		{
			label: "Company's net saving",
			value: formatEgp(outcome.netSaved),
			note: `We take ${formatShare(outcome.job.revenue, outcome.savings.saved)} of ${formatEgp(outcome.savings.saved)}`,
		},
	];

	return (
		<dl className="grid divide-card-ring overflow-hidden rounded-[10px] bg-card shadow-card sm:grid-cols-2 sm:divide-x-[0.5px] xl:grid-cols-4">
			{tiles.map((tile) => (
				<Tile key={tile.label} label={tile.label} value={tile.value} note={tile.note} />
			))}
		</dl>
	);
}

/**
 * The candidates at each stage of the job, in order, slash-separated: the shape of the funnel
 * the price is for.
 *
 *   100 analyzed, 40 called, 20 assessed, 5 interviewed → "100/40/20/5"
 */
function pipelineOf(job: JobEconomics): string {
	return job.stages
		.map((stage) => formatWhole(candidates.of(stage.candidates).toNumber()))
		.join("/");
}

/**
 * One headline number, as Linear's chart legends show theirs (DESIGN.md §10): what it is in
 * 12px grey, the number big beneath it, then a line on it in grey; inset 16px.
 */
function Tile({ label, value, note }: { label: string; value: string; note: string }) {
	return (
		<div className="flex flex-col gap-1 px-4 py-3.5">
			<dt className="text-meta text-mute">{label}</dt>
			<dd className="text-heading-md text-ink tabular-nums">{value}</dd>
			<dd className="truncate text-meta text-mute tabular-nums">{note}</dd>
		</div>
	);
}
