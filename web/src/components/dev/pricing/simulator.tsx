"use client";

/** The pricing simulator's page (Simulator), development only. */
import { DirectionProvider } from "@base-ui/react/direction-provider";
import { egp } from "@xhire/common";
import { cx } from "class-variance-authority";

import { Button } from "@/components/common/button";
import { Breakdown } from "@/components/dev/pricing/breakdown";
import { Comparison } from "@/components/dev/pricing/comparison";
import { Controls } from "@/components/dev/pricing/controls";
import { Costs } from "@/components/dev/pricing/costs";
import { formatEgp } from "@/components/dev/pricing/format";
import { useSavedScenario } from "@/components/dev/pricing/saved";
import { Savings } from "@/components/dev/pricing/savings";
import { Summary } from "@/components/dev/pricing/summary";
import { Navbar } from "@/components/navbar";
import { PANEL_LOOK } from "@/components/shell";
import type { Scenario } from "@/cost/scenario";
import { simulate } from "@/cost/simulate";

/**
 * The pricing simulator at /dev/pricing, development only (see this folder's README).
 *
 * It holds one scenario (scenario.ts), kept in the browser between visits until Reset in the
 * header (a 24px button, sm) forgets it (saved.ts), runs the cost model on it on every change
 * (`simulate`, in cost/simulate.ts) and shows the result, laid out as Linear lays out a project
 * (DESIGN.md §6): an inset panel on the app's surface, its 44px header, the numbers in a column
 * and the controls in a properties column beside them, the two scrolling together under the
 * header. Ours alone, so English only and left to right whatever the locale.
 *
 *   ┌ Development › Pricing simulator ─ 1 USD = 54 EGP today · 60 EGP in prices  (Reset) ┐
 *   │ Pricing simulator                          │ ┌ Exchange rate ───────┐ │
 *   │ ┌ price │ cost │ profit │ net saving ┐     │ │ Today (costs) 54 EGP │ │
 *   │ Margins side by side                       │ ┌ Price per candidate ┐ │
 *   │ ┌──────────────────────────────────┐       │ │ …                │ │
 *   └────────────────────────────────────────────┴────────────────────┘
 */
export function Simulator() {
	const saved = useSavedScenario();
	const scenario = saved.scenario;
	/** The cost model run on the scenario, afresh on every change. */
	const outcome = simulate(scenario);

	return (
		<DirectionProvider direction="ltr">
			<div dir="ltr" lang="en" className="flex h-dvh bg-app md:p-2">
				<main className={cx("flex min-w-0 flex-1 flex-col overflow-hidden", PANEL_LOOK)}>
					<Navbar crumbs={[{ label: "Development" }, { label: "Pricing simulator" }]}>
						<Rate scenario={scenario} />
						<Button variant="secondary" size="sm" track="reset-pricing" onClick={saved.reset}>
							Reset
						</Button>
					</Navbar>
					<div className="min-h-0 flex-1 overflow-y-auto">
						<div className="grid items-start lg:grid-cols-[minmax(0,1fr)_24rem]">
							<article className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-8 px-8 py-8">
								<Intro />
								<Summary scenario={scenario} outcome={outcome} />
								<Comparison scenario={scenario} outcome={outcome} />
								<Breakdown outcome={outcome} />
								<Savings outcome={outcome} />
								<Costs scenario={scenario} outcome={outcome} />
							</article>
							<aside aria-label="Scenario" className="px-4 py-4">
								<Controls scenario={scenario} outcome={outcome} onChange={saved.change} />
							</aside>
						</div>
					</div>
				</main>
			</div>
		</DirectionProvider>
	);
}

/** The page's title, and what it does in grey under it. */
function Intro() {
	return (
		<header className="flex flex-col gap-1">
			<h1 className="text-title text-ink">Pricing simulator</h1>
			<p className="text-ui-label text-mute">
				Prices tried against the cost model in web/src/cost. Change an assumption there and this
				page reloads with it.
			</p>
		</header>
	);
}

/**
 * The two exchange rates set, in grey at the header's end, as the numbers rest on them.
 *
 *   { cost: 54, price: 60 } → "1 USD = 54 EGP today · 60 EGP in prices"
 */
function Rate({
	scenario,
}: {
	/** The scenario whose rates these are. */
	scenario: Scenario;
}) {
	/** Each rate as EGP: 54 → "54 EGP". */
	const today = formatEgp(egp(scenario.rate.cost).units);
	const priced = formatEgp(egp(scenario.rate.price).units);
	return (
		<span className="text-meta text-mute tabular-nums">
			1 USD = {today} today · {priced} in prices
		</span>
	);
}
