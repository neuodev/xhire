import { env } from "cloudflare:workers";
import { application } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { z } from "zod";

/**
 * migrations/0060_report_terms.sql: reports stored under the old terms take the new ones. Each test
 * stores a report in the old shape, as production held them, past the model's checks, and runs the
 * migration against it.
 */

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0060_report_terms.sql";

/** A row of it, as far as these tests read one. */
const RowSchema = z.object({ report: z.string() });

/** What a repository's tree said, under the term it was stored with and the one it moves to. */
const TREE = { files: 4, sourceFiles: 1, ci: [] };

/** Runs the migration's statements against the test database. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/** Stores an analysis's report as it was written before the migration. */
async function storeAnalysis({
	applicationId,
	source,
	report,
}: {
	/** The application it is about. */
	applicationId: ApplicationId;
	/** The source it read. */
	source: string;
	/** The report, in the old shape. */
	report: object;
}) {
	await env.DB.prepare(
		"INSERT INTO analyses (application_id, source, version, report, created_at) VALUES (?, ?, 1, ?, 0)",
	)
		.bind(applicationId, source, JSON.stringify(report))
		.run();
}

/** Stores an assessment's evaluation as it was written before the migration. */
async function storeEvaluation(applicationId: ApplicationId, report: object) {
	await env.DB.prepare(
		"INSERT INTO assessment_evaluations (application_id, version, report, created_at) VALUES (?, 1, ?, 0)",
	)
		.bind(applicationId, JSON.stringify(report))
		.run();
}

/** The analysis stored for this source, as JSON read back. */
async function readAnalysis(applicationId: ApplicationId, source: string): Promise<unknown> {
	const row = await env.DB.prepare(
		"SELECT report FROM analyses WHERE application_id = ? AND source = ?",
	)
		.bind(applicationId, source)
		.first();
	return JSON.parse(RowSchema.parse(row).report);
}

/** The assessment's evaluation stored for this application, as JSON read back. */
async function readEvaluation(applicationId: ApplicationId): Promise<unknown> {
	const row = await env.DB.prepare(
		"SELECT report FROM assessment_evaluations WHERE application_id = ?",
	)
		.bind(applicationId)
		.first();
	return JSON.parse(RowSchema.parse(row).report);
}

describe("0060_report_terms", () => {
	it("moves a CV's reason to skip, keeping a null null", async () => {
		const read = await application();
		const scan = await application();
		const answers = { seniority: { senior: 1 } };
		await storeAnalysis({
			applicationId: read.applicationId,
			source: "cv",
			report: { silence: null, answers, prompt: "prompts/cv.txt" },
		});
		await storeAnalysis({
			applicationId: scan.applicationId,
			source: "cv",
			report: { silence: "empty", answers: {}, prompt: null },
		});

		await migrate();

		expect(await readAnalysis(read.applicationId, "cv")).toEqual({
			skipped: null,
			answers,
			prompt: "prompts/cv.txt",
		});
		expect(await readAnalysis(scan.applicationId, "cv")).toEqual({
			skipped: "empty",
			answers: {},
			prompt: null,
		});
	});

	it("moves each LinkedIn flag's details, in order, and leaves a LinkedIn with no flag alone", async () => {
		const flagged = await application();
		const quiet = await application();
		const rest = { recommendations: [], answers: {}, prompt: null };
		await storeAnalysis({
			applicationId: flagged.applicationId,
			source: "linkedin",
			report: {
				silence: null,
				flags: [
					{ flag: "gap", facts: { from: "2021-04", to: "2022-01", months: 9 } },
					{ flag: "no-photo", facts: {} },
				],
				...rest,
			},
		});
		await storeAnalysis({
			applicationId: quiet.applicationId,
			source: "linkedin",
			report: { silence: "no-linkedin", flags: [], ...rest },
		});

		await migrate();

		expect(await readAnalysis(flagged.applicationId, "linkedin")).toEqual({
			skipped: null,
			flags: [
				{ flag: "gap", details: { from: "2021-04", to: "2022-01", months: 9 } },
				{ flag: "no-photo", details: {} },
			],
			...rest,
		});
		expect(await readAnalysis(quiet.applicationId, "linkedin")).toEqual({
			skipped: "no-linkedin",
			flags: [],
			...rest,
		});
	});

	it("moves each GitHub repository's summary, in order", async () => {
		const { applicationId } = await application();
		await storeAnalysis({
			applicationId,
			source: "github",
			report: {
				silence: null,
				activity: null,
				pick: null,
				repositories: [
					{ name: "ledger", facts: TREE },
					{ name: "billing", facts: { ...TREE, files: 9 } },
				],
				openSource: null,
			},
		});

		await migrate();

		expect(await readAnalysis(applicationId, "github")).toEqual({
			skipped: null,
			activity: null,
			pick: null,
			repositories: [
				{ name: "ledger", summary: TREE },
				{ name: "billing", summary: { ...TREE, files: 9 } },
			],
			openSource: null,
		});
	});

	it("moves an assessment's terms, a submission not read keeping its null summary", async () => {
		const read = await application();
		const unread = await application();
		const answers = { "rubric-1": { met: 1 } };
		await storeEvaluation(read.applicationId, {
			silence: null,
			rubric: ["It builds."],
			facts: { tree: TREE, files: { read: 2, unread: 0 } },
			answers,
			prompt: "prompts/assessment.txt",
		});
		await storeEvaluation(unread.applicationId, {
			silence: "unreadable",
			rubric: [],
			facts: null,
			answers: {},
			prompt: null,
		});

		await migrate();

		expect(await readEvaluation(read.applicationId)).toEqual({
			skipped: null,
			rubric: ["It builds."],
			summary: { tree: TREE, files: { read: 2, unread: 0 } },
			answers,
			prompt: "prompts/assessment.txt",
		});
		expect(await readEvaluation(unread.applicationId)).toEqual({
			skipped: "unreadable",
			rubric: [],
			summary: null,
			answers: {},
			prompt: null,
		});
	});

	it("changes nothing when run again", async () => {
		const { applicationId } = await application();
		await storeAnalysis({
			applicationId,
			source: "linkedin",
			report: { silence: null, flags: [{ flag: "no-photo", facts: {} }], answers: {} },
		});

		await migrate();
		const once = await readAnalysis(applicationId, "linkedin");
		await migrate();

		expect(await readAnalysis(applicationId, "linkedin")).toEqual(once);
		expect(once).toEqual({
			skipped: null,
			flags: [{ flag: "no-photo", details: {} }],
			answers: {},
		});
	});
});
