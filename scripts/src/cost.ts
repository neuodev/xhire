// Prints what each hiring stage costs us per candidate and what we would charge for it,
// then what a whole job costs and earns, and what the market gives us a month, in USD and
// EGP. The assumptions live in src/cost/: rates.ts holds vendor prices and the exchange
// rate, each stage has its own file of parameters, job.ts holds the funnel and the
// applicant counts, and market.ts the market.
//
// Usage: pnpm scripts cost

import { assessment } from "@/cost/assessment";
import {
	companySavings,
	type JobEconomics,
	jobEconomics,
	type Stage,
	stageCostEgp,
	stagePriceEgp,
	toEgp,
} from "@/cost/calc";
import { interview } from "@/cost/interview";
import { applicantsPerJob, funnel } from "@/cost/job";
import { boards, goalShare, jobsPerMonth, jobsPostedPerMonth } from "@/cost/market";
import { currency, monthly } from "@/cost/rates";
import { employment, interviewerCounts, people, tasks } from "@/cost/savings";
import { screening } from "@/cost/screening";

const stages: Stage[] = [screening, assessment, interview];

console.log(
	`1 USD = ${currency.usdToEgp} EGP + ${currency.cardFxFee * 100}% card fee = ${toEgp(1).toFixed(2)} EGP\n`,
);
for (const stage of stages) printStage(stage);
printMarket();
const jobs = applicantsPerJob.map((applicants) =>
	jobEconomics({ applicants, funnel, jobsPerMonth }),
);
printJobs(jobs);
printSavings(jobs);
printPeriod({ jobs, label: "month", months: 1 });
printPeriod({ jobs, label: "year", months: 12 });

function printStage(stage: Stage) {
	const totalUsd = stage.items.reduce((sum, item) => sum + item.usd, 0);
	const costEgp = stageCostEgp(stage);
	const price = stagePriceEgp(stage);

	console.log(`${stage.name}: cost per candidate`);
	table({
		header: ["Item", "USD", "EGP", "Share", "What went in"],
		rows: [
			...stage.items.map((item) => [
				item.name,
				item.usd.toFixed(4),
				toEgp(item.usd).toFixed(2),
				percent(totalUsd === 0 ? 0 : item.usd / totalUsd),
				item.detail,
			]),
			["Total", totalUsd.toFixed(4), costEgp.toFixed(2), "100%", ""],
		],
		leftAligned: [0, 4],
	});
	console.log(
		`\nPrice: ${price} EGP per candidate, keeping ${percent(stage.pricing.grossMargin)} gross margin` +
			` (cost is ${percent(costEgp / price)} of it).\n`,
	);
}

function printMarket() {
	console.log("Market: jobs posted in Egypt per month");
	table({
		header: ["", "Jobs"],
		rows: [
			...boards.map((board) => [board.name, whole(board.jobsPerMonth)]),
			["Market", whole(jobsPostedPerMonth)],
			[`Our goal: ${percent(goalShare)}`, whole(jobsPerMonth)],
		],
		leftAligned: [0],
	});
	console.log("");
}

function printJobs(jobs: JobEconomics[]) {
	const overheadUsd = monthly.vpsUsd + monthly.cloudflareUsd;
	console.log(`Per job, in EGP (${stageNames()})`);
	table({
		header: [
			"Applicants",
			...funnel.map(({ reached }) => reached),
			...funnel.map(({ stage }) => stage.name),
			"Overhead",
			"Total cost",
			"Revenue",
			"Profit",
			"Margin",
		],
		rows: jobs.map((job) => [
			String(job.applicants),
			...job.stages.map((stage) => whole(stage.candidates)),
			...job.stages.map((stage) => whole(stage.costEgp)),
			whole(job.overheadEgp),
			whole(job.costEgp),
			whole(job.revenueEgp),
			whole(job.profitEgp),
			percent(job.margin),
		]),
		leftAligned: [],
	});
	console.log(
		`\n${funnel.map(({ reached }) => reached).join(", ")}: candidates who reach the stage` +
			` (${funnel.map(({ stage, share }) => `${stage.name} ${percent(share)}`).join(", ")}).` +
			`\n${funnel.map(({ stage }) => stage.name).join(", ")}: what those candidates cost us.` +
			`\nOverhead: the fixed bills, $${overheadUsd} a month, split across ${whole(jobsPerMonth)} jobs.\n`,
	);
}

// What a company saves per job by hiring through us: its people's time, minus our price.
function printSavings(jobs: JobEconomics[]) {
	const hourly = (who: "recruiter" | "senior") =>
		(people[who].monthlySalaryEgp * employment.employerCostMultiplier) /
		employment.workingHoursPerMonth;
	const label = (count: number) => `${count} interviewer${count === 1 ? "" : "s"}`;

	console.log("Per job: what the company saves, in EGP");
	table({
		header: [
			"Applicants",
			"Recruiter hours",
			...interviewerCounts.map((count) => `Senior hours, ${label(count)}`),
			...interviewerCounts.map((count) => `Saved, ${label(count)}`),
			"Our price",
			...interviewerCounts.map((count) => `Net saved, ${label(count)}`),
		],
		rows: jobs.map((job) => {
			const savings = interviewerCounts.map((interviewers) =>
				companySavings({ applicants: job.applicants, interviewers, tasks, people, employment }),
			);
			return [
				String(job.applicants),
				...savings.slice(0, 1).map((saving) => whole(saving.recruiterHours)),
				...savings.map((saving) => whole(saving.seniorHours)),
				...savings.map((saving) => whole(saving.savedEgp)),
				whole(job.revenueEgp),
				...savings.map((saving) => whole(saving.savedEgp - job.revenueEgp)),
			];
		}),
		leftAligned: [],
	});
	console.log(
		`\nSaved: the hours the company's people would spend on ${tasks.map((task) => task.name).join(", ")},` +
			` at ${whole(hourly("recruiter"))} EGP an hour for a recruiter and ${whole(hourly("senior"))} for a senior.` +
			"\nOur price: what the company pays us for the job. Net saved: saved minus our price.\n",
	);
}

// What the jobs we run at our goal earn over `months` months: a job's numbers × jobs per
// month × months.
function printPeriod({
	jobs,
	label,
	months,
}: {
	jobs: JobEconomics[];
	label: string;
	months: number;
}) {
	const jobsInPeriod = jobsPerMonth * months;
	console.log(`Per ${label} at our goal, ${whole(jobsInPeriod)} jobs, in EGP (${stageNames()})`);
	table({
		header: ["Applicants per job", "Revenue", "Total cost", "Profit"],
		rows: jobs.map((job) => [
			String(job.applicants),
			whole(job.revenueEgp * jobsInPeriod),
			whole(job.costEgp * jobsInPeriod),
			whole(job.profitEgp * jobsInPeriod),
		]),
		leftAligned: [],
	});
	console.log("");
}

// The stages a job's numbers include: "Screening + Assessment review + Interview".
function stageNames(): string {
	return funnel.map(({ stage }) => stage.name).join(" + ");
}

// Prints a table: each column as wide as its widest cell, numbers right-aligned, the
// columns listed in `leftAligned` (text) left-aligned.
function table({
	header,
	rows,
	leftAligned,
}: {
	header: string[];
	rows: string[][];
	leftAligned: number[];
}) {
	const all = [header, ...rows];
	const widths = header.map((_, column) =>
		Math.max(...all.map((cells) => cellLength({ cells, column }))),
	);
	for (const cells of all) {
		const line = cells.map((cell, column) => {
			const width = widths.at(column);
			if (width === undefined) return cell;
			if (leftAligned.includes(column)) return cell.padEnd(width);
			return cell.padStart(width);
		});
		console.log(line.join("   ").trimEnd());
	}
}

function cellLength({ cells, column }: { cells: string[]; column: number }): number {
	const cell = cells.at(column);
	if (cell === undefined) return 0;
	return cell.length;
}

// A whole number with thousands separators: 1,234.
function whole(value: number): string {
	return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function percent(share: number): string {
	return `${(share * 100).toFixed(0)}%`;
}
