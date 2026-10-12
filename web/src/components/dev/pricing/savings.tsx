import { Section } from "@/components/common/section";
import { egp, whole } from "@/components/dev/pricing/format";
import { Bar } from "@/components/dev/pricing/parts";
import type { Outcome } from "@/cost/simulate";

/**
 * What the company's own people would cost for the same job (cost/savings.ts lists the
 * work), what it pays us instead, and the bar of how much of the saving we take.
 */
export function Savings({ outcome }: { outcome: Outcome }) {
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
