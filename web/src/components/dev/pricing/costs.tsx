import type { Egp } from "@xhire/common";

import { Cell, HeadCell, Row, RowHead, Table } from "@/components/common/table";
import { Tooltip } from "@/components/common/tooltip";
import { formatExactEgp, formatShare } from "@/components/dev/pricing/format";
import { Titled } from "@/components/dev/pricing/parts";
import { type LineItem, type Stage, stageCost, toEgp } from "@/cost/calc";
import type { Vendor } from "@/cost/rates";
import type { Scenario } from "@/cost/scenario";
import type { Outcome } from "@/cost/simulate";

/**
 * What one candidate costs us at each stage, item by item, straight from the model, a table each
 * (common/table.tsx): who bills the item, how its number was built, its share of the stage, and its
 * cost; what it is for shows on its name's hover. The screening call's items follow the length set
 * in the controls, and every amount the exchange rate set there.
 */
export function Costs({ scenario, outcome }: { scenario: Scenario; outcome: Outcome }) {
	return (
		<div className="flex flex-col gap-8">
			{outcome.funnel.map(({ stage }) => (
				<StageCosts key={stage.name} stage={stage} usdToEgp={scenario.usdToEgp} />
			))}
		</div>
	);
}

/**
 * A stage's items, each with its share of the stage's cost, in EGP at `usdToEgp` pounds a
 * dollar, then their total.
 *
 *   Screening interview: 24.85 EGP per candidate
 *   Item             Billed by   How                       Share   Cost
 *   Speech-to-text   Google      $0.018 per minute × 15    58%     14.31 EGP
 */
function StageCosts({ stage, usdToEgp }: { stage: Stage; usdToEgp: number }) {
	const total = stageCost({ stage, usdToEgp });
	return (
		<Titled title={`${stage.name}: ${formatExactEgp(total)} per candidate`}>
			<Table
				head={
					<>
						<HeadCell>Item</HeadCell>
						<HeadCell>Billed by</HeadCell>
						<HeadCell>How</HeadCell>
						<HeadCell end>Share</HeadCell>
						<HeadCell end>Cost</HeadCell>
					</>
				}
			>
				{stage.items.map((item) => (
					<Item key={item.name} item={item} total={total} usdToEgp={usdToEgp} />
				))}
				<Row tone="total">
					<RowHead span={4}>Per candidate</RowHead>
					<Cell align="end">{formatExactEgp(total)}</Cell>
				</Row>
			</Table>
		</Titled>
	);
}

/**
 * One line item: its name (what it is for on hover), who bills it, how its number was built, its
 * share of the stage and its cost.
 *
 *   Clef: CV   Cloudflare Workers AI   clef · 2.0k state + 6 questions = 2.3k in   1%   0.03 EGP
 */
function Item({ item, total, usdToEgp }: { item: LineItem; total: Egp; usdToEgp: number }) {
	const cost = toEgp({ amount: item.usd, usdToEgp });
	return (
		<Row>
			<RowHead>
				<Tooltip content={item.why}>
					<span className="cursor-default">{item.name}</span>
				</Tooltip>
			</RowHead>
			<Cell>{NAME_BY_VENDOR[item.vendor]}</Cell>
			<Cell>
				<span className="font-mono text-meta text-mute">{item.detail}</span>
			</Cell>
			<Cell align="end">{formatShare(cost, total)}</Cell>
			<Cell align="end">{formatExactEgp(cost)}</Cell>
		</Row>
	);
}

/** Each vendor's name, as the table reads it: who sends the bill. */
const NAME_BY_VENDOR: Record<Vendor, string> = {
	anthropic: "Anthropic",
	clef: "Cloudflare Workers AI",
	google: "Google",
	openai: "OpenAI",
	elevenlabs: "ElevenLabs",
	apify: "Apify (HarvestAPI)",
};
