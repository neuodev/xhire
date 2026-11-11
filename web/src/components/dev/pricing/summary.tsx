import { egp } from "@xhire/common";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";

import {
	formatEgp,
	formatPercent,
	formatShare,
	formatWhole,
} from "@/components/dev/pricing/format";
import type { JobEconomics } from "@/cost/calc";
import type { Scenario } from "@/cost/scenario";
import type { Outcome } from "@/cost/simulate";
import { candidates } from "@/cost/units";

/**
 * The scenario's headline numbers for one job, as Linear heads a project's progress (DESIGN.md
 * §10): one card (10px corners, bg-card, a 0.5px ring) in two bands on one four-column grid.
 *
 * The first band is the job today: what the company pays, what it costs us at today's rate,
 * what we keep, and what the company is left with of what it saves; each a 12px grey label, its
 * number big beneath, a grey line under it. The second, a 13px row under a 0.5px line, is the
 * worst case: our cost and profit at the rate prices are set against, should the pound fall that
 * far (simulate.ts, `worst`), each under its number of today, and what the fall takes off.
 *
 *   Price per job        │ Our cost per job  │ Profit per job    │ Company's net saving
 *   6,200 EGP            │ 1,700 EGP         │ 4,500 EGP         │ 9,254 EGP
 *   100/40/20/5 pipeline │ 27% of the price  │ 73% of the price  │ We take 40% of 15,454 EGP
 *   ─────────────────────┼───────────────────┼───────────────────┼──────────────────────────
 *   If $1 hits 60 EGP    │ 1,888 EGP  30%    │ 4,312 EGP  70%    │ −188 EGP profit a job
 */
export function Summary({ scenario, outcome }: { scenario: Scenario; outcome: Outcome }) {
	return (
		<section aria-label="One job" className="overflow-hidden rounded-[10px] bg-card shadow-card">
			<Band as="dl">
				<Stat label="Price per job" value={formatEgp(outcome.job.revenue)}>
					{describePipeline(outcome.job)} pipeline
				</Stat>
				<Stat label="Our cost per job" value={formatEgp(outcome.job.cost)}>
					{formatShare(outcome.job.cost, outcome.job.revenue)} of the price
				</Stat>
				<Stat label="Profit per job" value={formatEgp(outcome.job.profit)}>
					{formatPercent(outcome.job.margin)} of the price
				</Stat>
				<Stat label="Company's net saving" value={formatEgp(outcome.net)}>
					We take {formatShare(outcome.job.revenue, outcome.savings.saved)} of{" "}
					{formatEgp(outcome.savings.saved)}
				</Stat>
			</Band>
			<WorstCase scenario={scenario} outcome={outcome} />
		</section>
	);
}

/**
 * The worst-case row: the rate it is at, our cost and profit at it, each with its share of the
 * price, and the profit the fall takes off a job.
 *
 *   54 → 60 EGP a dollar: 1,700 → 1,888 EGP cost, 2,840 → 2,652 EGP profit → "−188 EGP"
 */
function WorstCase({ scenario, outcome }: { scenario: Scenario; outcome: Outcome }) {
	const lost = egp.of(outcome.job.profit).minus(egp.of(outcome.worst.profit)).units;
	return (
		<Band edge>
			<WorstCell>
				<span className="text-body">If $1 hits {formatWhole(scenario.rate.price)} EGP</span>
				<span className="text-mute">from {formatWhole(scenario.rate.cost)}</span>
			</WorstCell>
			<WorstCell>
				<span className="text-ink">{formatEgp(outcome.worst.cost)}</span>
				<span className="text-mute">{formatShare(outcome.worst.cost, outcome.worst.revenue)}</span>
			</WorstCell>
			<WorstCell>
				<span className="text-ink">{formatEgp(outcome.worst.profit)}</span>
				<span className="text-mute">{formatPercent(outcome.worst.margin)}</span>
			</WorstCell>
			<WorstCell>
				<span className="text-mute">−{formatEgp(lost)} profit a job</span>
			</WorstCell>
		</Band>
	);
}

/**
 * Describes the candidates at each stage of the job, in order, slash-separated: the shape of the
 * funnel the price is for.
 *
 *   100 analyzed, 40 called, 20 assessed, 5 interviewed → "100/40/20/5"
 */
function describePipeline(job: JobEconomics): string {
	return job.stages
		.map((stage) => formatWhole(candidates.of(stage.candidates).toNumber()))
		.join("/");
}

/**
 * One band of the card: four cells on the shared grid, two by two on a narrower screen, apart by
 * 0.5px lines of the ring's colour; `edge` draws one above it too.
 */
const band = cva("grid divide-card-ring sm:grid-cols-2 sm:divide-x-[0.5px] xl:grid-cols-4", {
	variants: {
		edge: { true: "border-card-ring border-t-[0.5px]", false: "" },
	},
	defaultVariants: { edge: false },
});

/** A band of the card (`band`), as the list of stats or as the worst-case row. */
function Band({
	edge,
	as: Tag = "div",
	children,
}: VariantProps<typeof band> & { as?: "div" | "dl"; children: ReactNode }) {
	return <Tag className={band({ edge })}>{children}</Tag>;
}

/**
 * A headline as Linear's progress legend shows one: what it is in 12px grey, the number big
 * beneath it on one line, then a line on it in grey; inset 16px.
 */
function Stat({ label, value, children }: { label: string; value: string; children: ReactNode }) {
	return (
		<div className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
			<dt className="text-meta text-mute">{label}</dt>
			<dd className="whitespace-nowrap text-heading-md text-ink tabular-nums">{value}</dd>
			<dd className="truncate text-meta text-mute tabular-nums">{children}</dd>
		</div>
	);
}

/** One cell of the worst-case row: 13px, its parts 8px apart on one line; inset as the stats are. */
function WorstCell({ children }: { children: ReactNode }) {
	return (
		<div className="flex min-w-0 items-baseline gap-2 truncate whitespace-nowrap px-4 py-2.5 text-ui-label tabular-nums">
			{children}
		</div>
	);
}
