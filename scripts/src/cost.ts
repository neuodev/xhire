// Prints what each hiring stage costs us per candidate and what we would charge for it,
// then what a whole job costs and earns, in USD and EGP. The assumptions live in
// src/cost/: rates.ts holds vendor prices and the exchange rate, each stage has its own
// file of parameters, and job.ts holds the funnel and the applicant counts.
//
// Usage: pnpm scripts cost

import { assessment } from "@/cost/assessment";
import {
	type JobEconomics,
	jobEconomics,
	type LineItem,
	type Stage,
	stageCostEgp,
	stagePriceEgp,
	toEgp,
} from "@/cost/calc";
import { applicantsPerJob, funnel, jobsPerMonth } from "@/cost/job";
import { currency, monthly } from "@/cost/rates";
import { screening } from "@/cost/screening";

const stages: Stage[] = [screening, assessment];

// Column widths of the reports' tables; a column past the last width runs free.
const STAGE_WIDTHS = [22, 9, 8, 7];
const JOB_WIDTHS = [10, ...funnel.map(() => 17), 8, 8, 8, 8, 6];

console.log(
	`1 USD = ${currency.usdToEgp} EGP + ${currency.cardFxFee * 100}% card fee = ${toEgp(1).toFixed(2)} EGP\n`,
);
for (const stage of stages) printStage(stage);
printJobs();

function printStage(stage: Stage) {
	const totalUsd = stage.items.reduce((sum, item) => sum + item.usd, 0);
	const costEgp = stageCostEgp(stage);
	const price = stagePriceEgp(stage);

	console.log(`${stage.name}: cost per candidate`);
	console.log(
		row({ cells: ["Item", "USD", "EGP", "Share", "What went in"], widths: STAGE_WIDTHS }),
	);
	for (const item of stage.items) console.log(itemRow({ item, totalUsd }));
	console.log(
		row({
			cells: ["Total", totalUsd.toFixed(4), costEgp.toFixed(2), "100%", ""],
			widths: STAGE_WIDTHS,
		}),
	);
	console.log(
		`\nPrice: ${price} EGP per candidate, keeping ${stage.pricing.grossMargin * 100}% gross margin` +
			` (cost is ${((costEgp / price) * 100).toFixed(0)}% of it).\n`,
	);
}

function itemRow({ item, totalUsd }: { item: LineItem; totalUsd: number }): string {
	const share = totalUsd === 0 ? 0 : (item.usd / totalUsd) * 100;
	return row({
		cells: [
			item.name,
			item.usd.toFixed(4),
			toEgp(item.usd).toFixed(2),
			`${share.toFixed(0)}%`,
			item.detail,
		],
		widths: STAGE_WIDTHS,
	});
}

function printJobs() {
	const overheadUsd = monthly.vpsUsd + monthly.cloudflareUsd;
	console.log("Per job: cost and profit, in EGP");
	console.log(
		`Funnel: ${funnel.map(({ stage, share }) => `${stage.name} ${share * 100}%`).join(", ")}.` +
			` Overhead: $${overheadUsd} a month ÷ ${jobsPerMonth} jobs.`,
	);
	console.log(
		row({
			cells: [
				"Applicants",
				...funnel.map(({ stage }) => stage.name),
				"Overhead",
				"Cost",
				"Revenue",
				"Profit",
				"Margin",
			],
			widths: JOB_WIDTHS,
		}),
	);
	for (const applicants of applicantsPerJob) {
		console.log(jobRow(jobEconomics({ applicants, funnel, jobsPerMonth })));
	}
	console.log("\nStage columns: candidates who reach the stage, and what they cost us.\n");
}

function jobRow(job: JobEconomics): string {
	return row({
		cells: [
			String(job.applicants),
			...job.stages.map((stage) => `${stage.candidates.toFixed(0)}: ${stage.costEgp.toFixed(0)}`),
			job.overheadEgp.toFixed(0),
			job.costEgp.toFixed(0),
			job.revenueEgp.toFixed(0),
			job.profitEgp.toFixed(0),
			`${(job.margin * 100).toFixed(0)}%`,
		],
		widths: JOB_WIDTHS,
	});
}

function row({ cells, widths }: { cells: string[]; widths: number[] }): string {
	return cells
		.map((cell, index) => {
			const width = widths.at(index);
			if (width === undefined) return cell;
			if (index === 0) return cell.padEnd(width);
			return `${cell.padStart(width)}  `;
		})
		.join("");
}
