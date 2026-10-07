// Prints what each hiring stage costs us per candidate and what we would charge for it,
// in USD and EGP. The assumptions live in src/cost/: rates.ts holds vendor prices and the
// exchange rate, and each stage has its own file of parameters.
//
// Usage: pnpm scripts cost

import { assessment } from "@/cost/assessment";
import { type LineItem, priceEgp, type Stage, toEgp } from "@/cost/calc";
import { currency } from "@/cost/rates";
import { screening } from "@/cost/screening";

const stages: Stage[] = [screening, assessment];

// Column widths of the report's table; the last column runs free.
const WIDTHS = [22, 9, 8, 7];

const egpPerUsd = toEgp(1);
console.log(
	`1 USD = ${currency.usdToEgp} EGP + ${currency.cardFxFee * 100}% card fee = ${egpPerUsd.toFixed(2)} EGP\n`,
);

for (const stage of stages) printStage(stage);

function printStage(stage: Stage) {
	const totalUsd = stage.items.reduce((sum, item) => sum + item.usd, 0);
	const totalEgp = toEgp(totalUsd);
	const price = priceEgp({ costEgp: totalEgp, pricing: stage.pricing });

	console.log(`${stage.name}: cost per candidate`);
	console.log(row(["Item", "USD", "EGP", "Share", "What went in"]));
	for (const item of stage.items) console.log(itemRow({ item, totalUsd }));
	console.log(row(["Total", totalUsd.toFixed(4), totalEgp.toFixed(2), "100%", ""]));
	console.log(
		`\nPrice: ${price} EGP per candidate, keeping ${stage.pricing.grossMargin * 100}% gross margin` +
			` (cost is ${((totalEgp / price) * 100).toFixed(0)}% of it).` +
			` 100 candidates cost us ${(totalEgp * 100).toFixed(0)} EGP and bring in ${price * 100} EGP.\n`,
	);
}

function itemRow({ item, totalUsd }: { item: LineItem; totalUsd: number }): string {
	const share = totalUsd === 0 ? 0 : (item.usd / totalUsd) * 100;
	return row([
		item.name,
		item.usd.toFixed(4),
		toEgp(item.usd).toFixed(2),
		`${share.toFixed(0)}%`,
		item.detail,
	]);
}

function row(cells: string[]): string {
	return cells
		.map((cell, index) => {
			const width = WIDTHS.at(index);
			if (width === undefined) return cell;
			if (index === 0) return cell.padEnd(width);
			return `${cell.padStart(width)}  `;
		})
		.join("");
}
