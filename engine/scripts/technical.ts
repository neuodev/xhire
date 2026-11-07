/**
 * Development only: evaluates real technical interviews with the steps the workflow will use, for an
 * engineer to read each report against the call before anything is wired: whether Clef tells `partial` from
 * `accurate` against a truth, and `naive` from `optimal` (docs/interview/technical/evaluation.md). It writes
 * nothing to D1, spends real money on Clef, and reads D1 and the bucket as engine/.env says, so it needs the
 * local stack, or production's keys for real calls.
 *
 *   pnpm engine dev:technical -- <application id>...
 *
 * What Clef read and answered lands in tmp/evaluations/technical/<application id>/: each half's input and
 * questions (review.txt, review.json, coding.txt, coding.json), Clef's answers (output.json), and
 * report.md to read them by.
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ApplicationIdSchema, safe } from "@xhire/common";

import { judgeTechnical, readTechnicalEvidence } from "@/activities/interview/technical";
import { connectDb } from "@/database";
import { renderCodingQuestions, renderReviewQuestions } from "@/interview/technical/questions";
import { buildScorecard } from "@/interview/technical/scorecard";
import {
	canJudgeCoding,
	canJudgeReview,
	findSkipReason,
	renderCodingState,
	renderReviewState,
	type TechnicalEvidence,
} from "@/interview/technical/state";

/** The indent the JSON files are written with, for a person to read them. */
const JSON_INDENT = 2;

/** A value as JSON, for a person to read. */
function writeJson(value: unknown): string {
	return JSON.stringify(value, null, JSON_INDENT);
}

/** Writes what Clef reads about the review, and its questions, when it can be judged. */
async function writeReviewInputs(folder: string, evidence: TechnicalEvidence): Promise<void> {
	if (!canJudgeReview(evidence)) return;
	await Promise.all([
		writeFile(join(folder, "review.txt"), renderReviewState(evidence)),
		writeFile(join(folder, "review.json"), writeJson(renderReviewQuestions(evidence))),
	]);
}

/** Writes what Clef reads about the coding question, and its questions, when it can be judged. */
async function writeCodingInputs(folder: string, evidence: TechnicalEvidence): Promise<void> {
	if (!canJudgeCoding(evidence)) return;
	await Promise.all([
		writeFile(join(folder, "coding.txt"), renderCodingState(evidence)),
		writeFile(join(folder, "coding.json"), writeJson(renderCodingQuestions())),
	]);
}

/** Evaluates one application's interview, and writes what Clef read and answered to its own folder. */
async function evaluate(given: string): Promise<void> {
	const applicationId = ApplicationIdSchema.parse(given);
	const folder = join(import.meta.dirname, "../../tmp/evaluations/technical", applicationId);
	await rm(folder, { recursive: true, force: true });
	await mkdir(folder, { recursive: true });

	/** Nothing to judge: said, and nothing asked. */
	const read = await readTechnicalEvidence(applicationId);
	const skipped = findSkipReason(read.evidence);
	if (skipped !== null) {
		console.info(`${applicationId}: ${skipped}, so Clef is asked nothing`);
		return;
	}

	/** Written before asking, so a request Clef refuses can still be read. */
	await Promise.all([
		writeReviewInputs(folder, read.evidence),
		writeCodingInputs(folder, read.evidence),
	]);
	const judgement = await judgeTechnical({
		applicationId,
		interviewId: read.interviewId,
		evidence: read.evidence,
	});

	/** Both halves' answers in one, as their questions' ids never meet. */
	const answers = { ...judgement.review.answers, ...judgement.coding.answers };
	await Promise.all([
		writeFile(join(folder, "output.json"), writeJson(answers)),
		writeFile(join(folder, "report.md"), buildScorecard(answers, read.evidence).print()),
	]);
	console.info(`${applicationId}: ${join(folder, "report.md")}`);
}

const given = process.argv.slice(2);
if (given.length === 0) throw new Error("Usage: pnpm engine dev:technical -- <application id>...");
connectDb();

/** All at once, each failure reported, so one bad application leaves the rest to read. */
const results = await Promise.all(given.map((id) => safe(evaluate(id))));
const failed = results.filter((result) => result.errored());
for (const failure of failed) console.error(failure.error());
if (failed.length > 0) process.exit(1);
