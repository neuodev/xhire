/**
 * Development only: writes the assessment review's plan for a real repository, for an engineer to
 * check each anchor and truth by hand before anything is built on them. It spends real money on
 * Claude, and needs no stack, only ANTHROPIC_API_KEY.
 *
 *   pnpm engine dev:plan -- <repository path or URL> <job.json> <instructions.md>
 *
 * job.json is the brief: { "role", "description", "seniority", "skills": [] }. Everything it sends and
 * gets lands in tmp/plans/technical/<time>/ at the repository's root, each request before it is sent:
 * the text, the schema, each attempt's request and answer, and review.md, each question beside the
 * lines it points at, to read.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { safe } from "@xhire/common";
import { SENIORITIES } from "@xhire/db/schemas";
import { z } from "zod";

import { git } from "@/assessment/git";
import { type CloneReader, openClone } from "@/assessment/repository";
import { ask, type ClaudeRequest } from "@/clients/anthropic";
import type { FileText } from "@/github/repository";
import type { Feedback, ReviewedPlan } from "@/interview/technical/plan";
import { renderPlanMessage } from "@/interview/technical/prompt";
import { buildPlanReport } from "@/interview/technical/report";
import { buildPlanRequest, PLAN_FORMAT, readPlanAnswer } from "@/interview/technical/request";
import { readPlanFiles, SOURCE_CHARACTERS } from "@/interview/technical/source";

/** What the script takes, each a path or a URL. */
const ArgumentsSchema = z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]);

/** job.json: the job the plan is written for. */
const BriefSchema = z.strictObject({
	role: z.string().nullable(),
	description: z.string().nullable(),
	seniority: z.enum(SENIORITIES).nullable(),
	skills: z.array(z.string()),
});

/** The indent what is kept is written with, for a person to read it. */
const JSON_INDENT = 2;

/** Writes `value` as JSON under `name` in `folder`. */
async function writeJson({
	folder,
	name,
	value,
}: {
	folder: string;
	name: string;
	value: unknown;
}) {
	await writeFile(join(folder, name), JSON.stringify(value, null, JSON_INDENT));
}

/** Sends Sonnet the request, and reads its answer against the files it read. */
async function askSonnet({
	request,
	files,
}: {
	request: ClaudeRequest;
	files: readonly FileText[];
}): Promise<ReviewedPlan> {
	return readPlanAnswer(await ask(request), files);
}

/**
 * One attempt at the plan and its record: the request written before it is sent, then the answer:
 *   attempt 2 → attempt-2.request.json, then attempt-2.json
 */
async function runPlanAttempt({
	folder,
	attempt,
	message,
	feedback,
	files,
}: {
	folder: string;
	attempt: number;
	message: string;
	feedback: Feedback;
	files: readonly FileText[];
}): Promise<ReviewedPlan> {
	const request = buildPlanRequest(message, feedback);
	await writeJson({ folder, name: `attempt-${attempt}.request.json`, value: request });
	const reviewed = await askSonnet({ request, files });
	await writeJson({ folder, name: `attempt-${attempt}.json`, value: reviewed });
	console.log(`Attempt ${attempt}:`, reviewed.tokens, "broke:", reviewed.failed);
	return reviewed;
}

/** One attempt, and one more with feedback when its plan broke a rule; the last plan either way. */
async function draftPlan({
	folder,
	message,
	files,
}: {
	folder: string;
	message: string;
	files: readonly FileText[];
}): Promise<ReviewedPlan> {
	const first = await runPlanAttempt({ folder, attempt: 1, message, feedback: null, files });
	if (first.failed.length === 0) return first;
	const feedback = { answer: first.answer, failed: first.failed };
	return runPlanAttempt({ folder, attempt: 2, message, feedback, files });
}

/**
 * Runs `use` on a bare clone of the repository at `source`, as `withBundle` does on an archive's, in
 * a temporary folder deleted whatever happens:
 *   await withClone("https://github.com/galal/rate-limiter", readPlanFiles)
 */
async function withClone<T>(
	source: string,
	use: (repository: CloneReader) => Promise<T>,
): Promise<T> {
	const folder = await mkdtemp(join(tmpdir(), "plan-"));
	const clone = join(folder, "repo.git");

	/** Used before the folder goes, a failure rethrown after it has. */
	const result = await safe(async () => {
		await git(["clone", "--bare", "--quiet", source, clone]);
		return use(openClone({ clone, folder }));
	});
	await rm(folder, { recursive: true, force: true });
	return result.unwrap();
}

/** What the script was given: the repository, its job and its assessment's instructions. */
const [source, job, instructions] = ArgumentsSchema.parse(process.argv.slice(2));

/** Where this run writes: tmp/plans/technical/2026-11-02T18-34-02.518Z/, a run's time naming it. */
const folder = join(
	import.meta.dirname,
	"../../tmp/plans/technical",
	new Date().toISOString().replaceAll(":", "-"),
);
await mkdir(folder, { recursive: true });

/** The text Sonnet reads and the schema it answers in, written before any request is sent. */
const brief = BriefSchema.parse(JSON.parse(await readFile(job, "utf8")));
const assessment = await readFile(instructions, "utf8");
const files = await withClone(source, readPlanFiles);
const message = renderPlanMessage({ brief, assessment, repository: files });
console.log(`${files.length} files, ${message.length} of ${SOURCE_CHARACTERS} characters`);
await writeFile(join(folder, "plan.txt"), message);
await writeJson({ folder, name: "plan.schema.json", value: PLAN_FORMAT.schema });

/** The plan, and the document an engineer checks it by. */
const reviewed = await draftPlan({ folder, message, files });
await writeFile(join(folder, "review.md"), buildPlanReport(reviewed.answer, files).print());
console.log(reviewed.failed.length === 0 ? "Kept every rule." : "Broke rules after every attempt.");
console.log(`Read ${join(folder, "review.md")}`);
