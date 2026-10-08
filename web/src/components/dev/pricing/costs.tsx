import { Section } from "@/components/common/section";
import { exactEgp, share } from "@/components/dev/pricing/format";
import { Bar } from "@/components/dev/pricing/parts";
import { type LineItem, type Stage, stageCostEgp, toEgp } from "@/cost/calc";
import type { Outcome } from "@/cost/simulate";

// What one candidate costs us at each stage the job has, item by item, straight from the
// model: what the item is for, how its number was built, and its share of the stage. The
// screening call's items follow the length set in the controls.
export function Costs({ outcome }: { outcome: Outcome }) {
	return (
		<div className="flex flex-col gap-6">
			{outcome.funnel.map(({ stage, active }) => (
				<StageCosts key={stage.name} stage={stage} active={active} />
			))}
		</div>
	);
}

function StageCosts({ stage, active }: { stage: Stage; active: boolean }) {
	if (!active) return null;

	const totalEgp = stageCostEgp(stage);
	return (
		<Section title={`${stage.name}: ${exactEgp(totalEgp)} per candidate`}>
			<ul className="flex flex-col">
				{stage.items.map((item) => (
					<Item key={item.name} item={item} totalEgp={totalEgp} />
				))}
			</ul>
		</Section>
	);
}

function Item({ item, totalEgp }: { item: LineItem; totalEgp: number }) {
	const costEgp = toEgp(item.usd);
	return (
		<li className="flex flex-col gap-1.5 border-b border-hairline-soft py-3 last:border-0">
			<div className="flex items-baseline justify-between gap-4">
				<span className="text-label-sm text-ink">{item.name}</span>
				<span className="text-body-md text-ink tabular-nums">
					{exactEgp(costEgp)}, {share(costEgp, totalEgp)}
				</span>
			</div>
			<p className="text-body-sm text-body">{item.why}</p>
			<p className="font-mono text-body-sm text-mute">{item.detail}</p>
			<Bar part={costEgp} whole={totalEgp} />
		</li>
	);
}
