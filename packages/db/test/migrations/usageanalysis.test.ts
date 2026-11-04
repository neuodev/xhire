import { env } from "cloudflare:workers";
import { application } from "@test/seed";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * migrations/0058_usage_analysis.sql: the phase candidate analysis spends in becomes `analysis`, and
 * model_usage loses its last CHECKs. The setup already applied it to an empty database, so each test
 * makes the table again with the migration that last made it, stores rows as production held them
 * before it, and runs it.
 */

/** The migration that made the table 0058 replaces. */
const BEFORE = "0049_usage_google.sql";

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0058_usage_analysis.sql";

/** Every index on model_usage, by name, as the migration before it left them. */
const INDEXES = ["model_usage_by_application", "model_usage_by_org", "model_usage_by_session"];

/** What the rows hold in every column but their id and phase, by the column's name in SQL. */
const USAGE = {
	task: "screening-interview",
	provider: "anthropic",
	model: "claude-sonnet-5-5",
	mode: "batch",
	input_tokens: 4_526,
	output_tokens: 310,
	cache_write_tokens: 120,
	cache_read_tokens: 80,
	audio_ms: 90_000,
	characters: 250,
	input_price: 3,
	output_price: 15,
	cache_write_price: 3.75,
	cache_read_price: 0.3,
	audio_price: 0.0065,
	character_price: 0.04,
	cost_usd: 0.25,
	prompt: "prompts/0b6f/cv.txt",
	created_at: 1_000,
};

/** Runs a migration's statements against the test database, in one batch. */
async function runMigration(name: string): Promise<void> {
	const migration = env.TEST_MIGRATIONS.find((each) => each.name === name);
	if (migration === undefined) throw new Error(`No migration named ${name}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/**
 * Makes the table as it stood before 0058, with its CHECKs and indexes. 0049 itself copies from the
 * table it replaces, so the table stays in place for it to read: it has the same columns either way.
 */
async function restoreOldTable(): Promise<void> {
	await runMigration(BEFORE);
}

/** A row in this phase, for the application, its id random; says its id. */
async function insertUsage({
	orgId,
	jobId,
	applicationId,
	phase,
}: {
	orgId: string;
	jobId: string;
	applicationId: string;
	phase: string;
}): Promise<string> {
	const id = crypto.randomUUID();
	await env.DB.prepare(
		`INSERT INTO model_usage (
			id, org_id, job_id, application_id, session_id, phase, task, provider, model, mode,
			input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, audio_ms, characters,
			input_price, output_price, cache_write_price, cache_read_price, audio_price, character_price,
			cost_usd, prompt, created_at
		) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(
			id,
			orgId,
			jobId,
			applicationId,
			phase,
			USAGE.task,
			USAGE.provider,
			USAGE.model,
			USAGE.mode,
			USAGE.input_tokens,
			USAGE.output_tokens,
			USAGE.cache_write_tokens,
			USAGE.cache_read_tokens,
			USAGE.audio_ms,
			USAGE.characters,
			USAGE.input_price,
			USAGE.output_price,
			USAGE.cache_write_price,
			USAGE.cache_read_price,
			USAGE.audio_price,
			USAGE.character_price,
			USAGE.cost_usd,
			USAGE.prompt,
			USAGE.created_at,
		)
		.run();
	return id;
}

/** A row as 0058 left it, by its id. */
async function readUsage(id: string) {
	const row = await env.DB.prepare("SELECT * FROM model_usage WHERE id = ?").bind(id).first();
	if (row === null) throw new Error(`No usage ${id}`);
	return row;
}

/** The application, with the job it is to and the organisation charged. */
async function buildApplied() {
	const applied = await application();
	return { orgId: applied.orgId, jobId: applied.jobId, applicationId: applied.applicationId };
}

describe("0058_usage_analysis", () => {
	beforeEach(restoreOldTable);

	it("renames the screening phase, keeping every other column", async () => {
		const applied = await buildApplied();
		const id = await insertUsage({ ...applied, phase: "screening" });

		await runMigration(MIGRATION);

		expect(await readUsage(id)).toEqual({
			...USAGE,
			id,
			org_id: applied.orgId,
			job_id: applied.jobId,
			application_id: applied.applicationId,
			session_id: null,
			phase: "analysis",
		});
	});

	it.each(["interview", "assessment", "agent"])(
		"leaves the %s phase and every other column as they were",
		async (phase) => {
			const applied = await buildApplied();
			const id = await insertUsage({ ...applied, phase });

			await runMigration(MIGRATION);

			expect(await readUsage(id)).toEqual({
				...USAGE,
				id,
				org_id: applied.orgId,
				job_id: applied.jobId,
				application_id: applied.applicationId,
				session_id: null,
				phase,
			});
		},
	);

	it("leaves the table no CHECK, as zod holds its rules", async () => {
		await runMigration(MIGRATION);

		const { results } = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'model_usage' AND sql LIKE '%CHECK%'",
		).all();

		expect(results).toEqual([]);
	});

	it("makes every index again", async () => {
		await runMigration(MIGRATION);

		const { results } = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'model_usage' AND sql IS NOT NULL ORDER BY name",
		).all();

		expect(results.map(({ name }) => name)).toEqual(INDEXES);
	});
});
