/**
 * Development only: evaluates GitHub repositories against scripts/solutions/<assessment>/assessment.json
 * with the workflow's own steps, archiving each in the local bucket and asking Clef, and writes what
 * Clef read and answered to tmp/evaluations/<owner>-<name>-<assessment>/, with report.md to read it by.
 *
 *   pnpm engine evaluate -- task-queue https://github.com/galal/rate-limiter
 *   pnpm engine evaluate -- task-queue https://github.com/galal/{one,two}
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { newApplicationId } from "@xhire/common";
import { AssessmentFileSchema, GITHUB_REPOSITORY } from "@xhire/db/node";

import {
	archiveBundle,
	archiveItems,
	judgeSubmission,
	readArchivedSubmission,
} from "@/activities/assessment";
import { QUESTIONS } from "@/assessment/questions";
import { submissionState } from "@/assessment/state";
import type { Answers } from "@/clients/clef";

/** The indent the JSON files are written with, for a person to read them. */
const JSON_INDENT = 2;

/** Probabilities are shown as whole percents. */
const PERCENT = 100;

/** An option as a table cell: `met` 88%. */
function cell([option, probability]: [string, number]): string {
	return `\`${option}\` ${Math.round(probability * PERCENT)}%`;
}

/**
 * One table row per question, a rubric question beside its check, with Clef's two likeliest options:
 *   | rubric-1: `claim` is atomic | `met` 88% | `partly-met` 6% |
 */
function report(answers: Answers, rubric: string[]): string {
	const checks = new Map(rubric.map((check, index) => [`rubric-${index + 1}`, check]));
	const rows = Object.entries(answers).map(([id, options]) => {
		const check = checks.get(id);
		const question = check === undefined ? id : `${id}: ${check}`;
		const [answer, runnerUp] = Object.entries(options)
			.sort(([, a], [, b]) => b - a)
			.map(cell);
		return `| ${question.replaceAll("|", "\\|")} | ${answer} | ${runnerUp} |`;
	});
	return ["| Question | Answer | Runner-up |", "|---|---|---|", ...rows, ""].join("\n");
}

const [slug, ...urls] = process.argv.slice(2);
if (slug === undefined || urls.length === 0)
	throw new Error("Usage: pnpm engine evaluate -- <assessment> <github repository url>...");

const file = new URL(`../../scripts/solutions/${slug}/assessment.json`, import.meta.url);
const assessment = AssessmentFileSchema.parse(JSON.parse(await readFile(file, "utf8")));

/** Evaluates one repository, and writes what Clef read and answered to its own folder. */
async function evaluate(url: string): Promise<void> {
	const match = GITHUB_REPOSITORY.exec(url);
	const owner = match?.at(1);
	const name = match?.at(2);
	if (owner === undefined || name === undefined) throw new Error(`Not a GitHub repository: ${url}`);

	/** Cleared first, so a run that stops early leaves no answers from the one before. */
	const folder = new URL(`../../tmp/evaluations/${owner}-${name}-${slug}/`, import.meta.url);
	await rm(folder, { recursive: true, force: true });
	const write = (path: string, value: string) => writeFile(new URL(path, folder), value);
	const json = (value: unknown) => JSON.stringify(value, null, JSON_INDENT);

	/** A fresh id on every run, so a repository emptied since the last one finds no old archive. */
	const applicationId = newApplicationId();

	/**
	 * A repository that cannot be cloned reads as unreadable, as in the workflow. A failure to list
	 * its issues stops the run, or it would read as having none; a missing repository lists none.
	 */
	await Promise.all([
		archiveBundle({ applicationId, url }).catch((error) =>
			console.warn(`${url}: could not archive:`, error),
		),
		archiveItems({ applicationId, owner, name }),
	]);

	const submission = await readArchivedSubmission({
		applicationId,
		grading: { instructions: assessment.instructions, rubric: assessment.rubric },
	});
	if (submission === null) {
		console.info(`${url}: unreadable, so Clef is asked nothing`);
		return;
	}

	/** Written before asking, so a request Clef refuses can still be read. */
	await mkdir(folder, { recursive: true });
	await Promise.all([
		write("input.txt", submissionState(submission)),
		write("questions.json", json(QUESTIONS.render(submission))),
	]);
	const { answers } = await judgeSubmission({ applicationId, submission });
	await Promise.all([
		write("output.json", json(answers)),
		write("report.md", report(answers, submission.rubric)),
	]);
	console.info(`${url}: ${folder.pathname}report.md`);
}

const evaluated = await Promise.allSettled(urls.map(evaluate));
const failed = evaluated.filter((result) => result.status === "rejected");
for (const failure of failed) console.error(failure.reason);
if (failed.length > 0) process.exit(1);
