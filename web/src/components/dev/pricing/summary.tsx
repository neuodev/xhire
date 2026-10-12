import { egp, percent, share, whole } from "@/components/dev/pricing/format";
import type { Outcome } from "@/cost/simulate";

/**
 * The scenario's four headline numbers for one job: what the company pays, what it costs us,
 * what we keep, and what the company is left with of what it saves.
 */
export function Summary({ outcome }: { outcome: Outcome }) {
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
