"use client";

import { DirectionProvider } from "@base-ui/react/direction-provider";
import { useState } from "react";

import { Breakdown } from "@/components/dev/pricing/breakdown";
import { Comparison } from "@/components/dev/pricing/comparison";
import { Controls } from "@/components/dev/pricing/controls";
import { Costs } from "@/components/dev/pricing/costs";
import { exactEgp, percent } from "@/components/dev/pricing/format";
import { Savings } from "@/components/dev/pricing/savings";
import { START } from "@/components/dev/pricing/scenario";
import { Summary } from "@/components/dev/pricing/summary";
import { toEgp } from "@/cost/calc";
import { currency } from "@/cost/rates";
import { simulate } from "@/cost/simulate";
import { usd } from "@/cost/units";

/**
 * The pricing simulator at /dev/pricing, development only (see this folder's README).
 *
 * It holds one scenario (scenario.ts), runs the cost model on it on every change
 * (`simulate`, in cost/simulate.ts) and shows the result: the controls on the side, the
 * numbers beside them. Ours alone, so English only and left to right whatever the locale.
 */
export function Simulator() {
	const [scenario, setScenario] = useState(START);
	const outcome = simulate(scenario);

	return (
		<DirectionProvider direction="ltr">
			<div
				dir="ltr"
				lang="en"
				className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6"
			>
				<Header />
				<div className="grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
					<Controls scenario={scenario} outcome={outcome} onChange={setScenario} />
					<div className="flex min-w-0 flex-col gap-6">
						<Summary outcome={outcome} />
						<Comparison scenario={scenario} outcome={outcome} />
						<Breakdown outcome={outcome} />
						<Savings outcome={outcome} />
						<Costs outcome={outcome} />
					</div>
				</div>
			</div>
		</DirectionProvider>
	);
}

function Header() {
	return (
		<header className="flex flex-col gap-2">
			<p className="text-mono-eyebrow text-mute">Development only</p>
			<h1 className="text-heading-lg text-ink">Pricing simulator</h1>
			<p className="max-w-3xl text-body-md text-body">
				Try prices against the cost model in web/src/cost. Costs come from the model as it stands;
				change an assumption there and this page reloads with it. 1 USD = {currency.usdToEgp} EGP
				plus a {percent(currency.cardFxFee)} card fee, so {exactEgp(toEgp(usd(1).units))}.
			</p>
		</header>
	);
}
