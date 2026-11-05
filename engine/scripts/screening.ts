/**
 * Development only: evaluates real screening interviews with the steps the workflow will use, for a person to
 * read what Clef makes of spoken Egyptian Arabic before anything is wired
 * (docs/interview/screening/evaluation.md). It writes nothing to D1, spends real money on Clef, and reads D1
 * and the bucket as engine/.env says, so it needs the local stack, or production's keys for real calls.
 *
 *   pnpm engine dev:screening -- <application id>...
 *
 * What Clef read and answered lands in tmp/evaluations/screening/<application id>/, with report.md to read it
 * by: the score, each question's answer, and each question beside what the interviewer heard.
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ApplicationIdSchema, safe } from "@xhire/common";

import { judgeScreening, readScreeningEvidence } from "@/activities/interview/screening";
import { connectDb } from "@/database";
import { renderScreeningQuestions } from "@/interview/screening/questions";
import { buildReport } from "@/interview/screening/report";
import { findSkipReason, renderScreeningState } from "@/interview/screening/state";

/** The indent the JSON files are written with, for a person to read them. */
const JSON_INDENT = 2;

/** Evaluates one application's interview, and writes what Clef read and answered to its own folder. */
async function evaluate(given: string): Promise<void> {
	const applicationId = ApplicationIdSchema.parse(given);
	const folder = join(import.meta.dirname, "../../tmp/evaluations/screening", applicationId);
	await rm(folder, { recursive: true, force: true });
	await mkdir(folder, { recursive: true });
	const json = (value: unknown) => JSON.stringify(value, null, JSON_INDENT);

	const read = await readScreeningEvidence(applicationId);
	const skipped = findSkipReason(read.evidence);
	if (skipped !== null) {
		console.info(`${applicationId}: ${skipped}, so Clef is asked nothing`);
		return;
	}

	/** Written before asking, so a request Clef refuses can still be read. */
	await Promise.all([
		writeFile(join(folder, "input.txt"), renderScreeningState(read.evidence)),
		writeFile(join(folder, "questions.json"), json(renderScreeningQuestions(read.evidence))),
	]);
	const judgement = await judgeScreening({
		applicationId,
		interviewId: read.interviewId,
		evidence: read.evidence,
	});
	await Promise.all([
		writeFile(join(folder, "output.json"), json(judgement.answers)),
		writeFile(join(folder, "report.md"), buildReport(judgement.answers, read.evidence).print()),
	]);
	console.info(`${applicationId}: ${join(folder, "report.md")}`);
}

const given = process.argv.slice(2);
if (given.length === 0) throw new Error("Usage: pnpm engine dev:screening -- <application id>...");
connectDb();

/** All at once, each failure reported, so one bad application leaves the rest to read. */
const results = await Promise.all(given.map((id) => safe(evaluate(id))));
const failed = results.filter((result) => result.errored());
for (const failure of failed) console.error(failure.error());
if (failed.length > 0) process.exit(1);
