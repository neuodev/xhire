// Prints what each hiring stage costs us per candidate and what we would charge for it,
// then what a whole job costs and earns, and what the market gives us a month, in USD and
// EGP. The assumptions live in src/cost/: rates.ts holds vendor prices and the exchange
// rate, each stage has its own file of parameters, job.ts holds the funnel and the
// applicant counts, and market.ts the market.
//
// Usage: pnpm scripts cost --log-prefix=none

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

// Notes under the tables wrap at this many characters.
const NOTE_WIDTH = 88;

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
printGoal(jobs);

function printStage(stage: Stage) {
	const totalUsd = stage.items.reduce((sum, item) => sum + item.usd, 0);
	const costEgp = stageCostEgp(stage);
	const price = stagePriceEgp(stage);

	console.log(`${stage.name}: cost per candidate`);
	table({
		header: ["Item", "USD", "EGP", "Share"],
		rows: [
			...stage.items.flatMap((item) => [
				[
					item.name,
					item.usd.toFixed(4),
					toEgp(item.usd).toFixed(2),
					percent(totalUsd === 0 ? 0 : item.usd / totalUsd),
				],
				[`  ${item.detail}`],
			]),
			["Total", totalUsd.toFixed(4), costEgp.toFixed(2), "100%"],
		],
	});
	note([
		`Price: ${price} EGP per candidate, keeping ${percent(stage.pricing.grossMargin)} gross margin (cost is ${percent(costEgp / price)} of it).`,
	]);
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
	});
	console.log("");
}

// One column per applicant count, one row per number.
function printJobs(jobs: JobEconomics[]) {
	const overheadUsd = monthly.vpsUsd + monthly.cloudflareUsd;
	console.log(`Per job, in EGP (${stageNames()})`);
	table({
		header: applicantsHeader(jobs),
		rows: [
			...funnel.map(({ reached }, index) => [
				reached,
				...jobs.map((job) => whole(stageAt({ job, index }).candidates)),
			]),
			[],
			...funnel.map(({ stage }, index) => [
				`${stage.name} cost`,
				...jobs.map((job) => whole(stageAt({ job, index }).costEgp)),
			]),
			["Overhead", ...jobs.map((job) => whole(job.overheadEgp))],
			["Total cost", ...jobs.map((job) => whole(job.costEgp))],
			[],
			["Revenue", ...jobs.map((job) => whole(job.revenueEgp))],
			["Profit", ...jobs.map((job) => whole(job.profitEgp))],
			["Margin", ...jobs.map((job) => percent(job.margin))],
		],
	});
	note([
		`${funnel.map(({ reached }) => reached).join(", ")}: candidates who reach the stage (${funnel.map(({ stage, share }) => `${stage.name} ${percent(share)}`).join(", ")}).`,
		"Stage costs: what those candidates cost us.",
		`Overhead: the fixed bills, $${overheadUsd} a month, split across ${whole(jobsPerMonth)} jobs.`,
	]);
}

// What a company saves per job by hiring through us: its people's time, minus our price.
function printSavings(jobs: JobEconomics[]) {
	const hourly = (who: "recruiter" | "senior") =>
		(people[who].monthlySalaryEgp * employment.employerCostMultiplier) /
		employment.workingHoursPerMonth;
	const label = (count: number) => `${count} interviewer${count === 1 ? "" : "s"}`;
	const savingsFor = (job: JobEconomics, interviewers: number) =>
		companySavings({ applicants: job.applicants, interviewers, tasks, people, employment });

	console.log("Per job: what the company saves, in EGP");
	table({
		header: applicantsHeader(jobs),
		rows: [
			["Recruiter hours", ...jobs.map((job) => whole(savingsFor(job, 1).recruiterHours))],
			...interviewerCounts.map((count) => [
				`Senior hours, ${label(count)}`,
				...jobs.map((job) => whole(savingsFor(job, count).seniorHours)),
			]),
			[],
			...interviewerCounts.map((count) => [
				`Saved, ${label(count)}`,
				...jobs.map((job) => whole(savingsFor(job, count).savedEgp)),
			]),
			["Our price", ...jobs.map((job) => whole(job.revenueEgp))],
			...interviewerCounts.map((count) => [
				`Net saved, ${label(count)}`,
				...jobs.map((job) => whole(savingsFor(job, count).savedEgp - job.revenueEgp)),
			]),
		],
	});
	note([
		`Saved: the hours the company's people would spend on ${tasks.map((task) => task.name).join(", ")}, at ${whole(hourly("recruiter"))} EGP an hour for a recruiter and ${whole(hourly("senior"))} for a senior.`,
		"Our price: what the company pays us for the job. Net saved: saved minus our price.",
	]);
}

// What the jobs we run at our goal earn in a month and in a year: a job's numbers × jobs
// per month (× 12).
function printGoal(jobs: JobEconomics[]) {
	const periods = [
		{ label: "a month", months: 1 },
		{ label: "a year", months: 12 },
	];
	console.log(`At our goal, ${whole(jobsPerMonth)} jobs a month, in EGP (${stageNames()})`);
	table({
		header: applicantsHeader(jobs),
		rows: periods.flatMap(({ label, months }) => [
			[`Revenue ${label}`, ...jobs.map((job) => whole(job.revenueEgp * jobsPerMonth * months))],
			[`Total cost ${label}`, ...jobs.map((job) => whole(job.costEgp * jobsPerMonth * months))],
			[`Profit ${label}`, ...jobs.map((job) => whole(job.profitEgp * jobsPerMonth * months))],
			[],
		]),
	});
}

function applicantsHeader(jobs: JobEconomics[]): string[] {
	return ["Applicants per job", ...jobs.map((job) => String(job.applicants))];
}

// A job's numbers for the funnel stage at `index`.
function stageAt({ job, index }: { job: JobEconomics; index: number }) {
	const stage = job.stages.at(index);
	if (!stage) throw new Error(`job has no stage at ${index}`);
	return stage;
}

// Prints notes under a table, each wrapped at 88 characters, then a blank line.
function note(lines: string[]) {
	console.log("");
	for (const line of lines) console.log(wrap(line));
	console.log("");
}

function wrap(text: string): string {
	const lines: string[] = [];
	let line = "";
	for (const word of text.split(" ")) {
		if (line && line.length + word.length + 1 > NOTE_WIDTH) {
			lines.push(line);
			line = word;
			continue;
		}
		line = line ? `${line} ${word}` : word;
	}
	lines.push(line);
	return lines.join("\n");
}

// The stages a job's numbers include: "Screening + Assessment review + Interview".
function stageNames(): string {
	return funnel.map(({ stage }) => stage.name).join(" + ");
}

// Prints a table: each column as wide as its widest cell, the first column (labels)
// left-aligned, the rest (numbers) right-aligned. A row with a single cell is a line of
// text under the row above; an empty row is a blank line between groups.
function table({ header, rows }: { header: string[]; rows: string[][] }) {
	const all = [header, ...rows];
	const columns = all.filter((cells) => cells.length > 1);
	const widths = header.map((_, column) =>
		Math.max(...columns.map((cells) => cellLength({ cells, column }))),
	);
	for (const cells of all) {
		if (cells.length <= 1) {
			console.log(cells.join(""));
			continue;
		}
		const line = cells.map((cell, column) => {
			const width = widths.at(column);
			if (width === undefined) return cell;
			if (column === 0) return cell.padEnd(width);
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
