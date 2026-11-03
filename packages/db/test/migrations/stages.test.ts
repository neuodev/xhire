import { env } from "cloudflare:workers";
import { newOrgId, newUserId } from "@test/fixtures";
import { application } from "@test/seed";
import { type ApplicationId, STAGES } from "@xhire/common";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * migrations/0054_stage_names.sql: every stage gets one word, in the tables holding one and in the
 * agent's saved events. The setup already applied it to an empty database, so each test makes the
 * two tables again from the migrations that first made them, stores rows as production held them
 * before it, and runs it.
 */

/** The migrations that made the tables 0054 replaces, in order. */
const BEFORE = [
	"0016_transactions.sql",
	"0017_job_budgets.sql",
	"0053_charges_by_application.sql",
] as const;

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0054_stage_names.sql";

/** Every index on transactions, by name, as the migrations before it left them. */
const INDEXES = [
	"transactions_by_application",
	"transactions_by_job_stage",
	"transactions_by_org",
	"transactions_charge",
	"transactions_payment",
];

/** When the rows were written, and when they were resolved, in ms. */
const CREATED_AT = 1_000;
const RESOLVED_AT = 2_000;

/** What a charge takes, in piastres: signed, as a charge takes credit away. */
const CHARGE_AMOUNT = -800;

/** What a grant gives, in piastres. */
const GRANT_AMOUNT = 50_000;

/** The most candidates a budget row takes through its stage. */
const MAX_CANDIDATES = 100;

/** Runs a migration's statements against the test database, in one batch. */
async function runMigration(name: string): Promise<void> {
	const migration = env.TEST_MIGRATIONS.find((each) => each.name === name);
	if (migration === undefined) throw new Error(`No migration named ${name}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/** Makes the two tables as they stood before 0054, with their CHECKs and indexes. */
async function restoreOldTables(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare("DROP TABLE transactions"),
		env.DB.prepare("DROP TABLE job_budgets"),
	]);
	for (const name of BEFORE) await runMigration(name);
}

/** A charge under an old stage's name. */
function insertCharge({
	id,
	orgId,
	jobId,
	applicationId,
	stage,
	status,
}: {
	id: string;
	orgId: string;
	jobId: string;
	applicationId: ApplicationId;
	stage: string;
	status: "pending" | "settled" | "cancelled";
}) {
	const resolvedAt = status === "pending" ? null : RESOLVED_AT;
	return env.DB.prepare(
		`INSERT INTO transactions
			(id, org_id, kind, source, status, amount, job_id, application_id, stage, created_at, resolved_at)
		VALUES (?, ?, 'charge', 'system', ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(id, orgId, status, CHARGE_AMOUNT, jobId, applicationId, stage, CREATED_AT, resolvedAt)
		.run();
}

/** A row of the ledger as 0054 left it, by its id. */
async function readTransaction(id: string) {
	const row = await env.DB.prepare("SELECT * FROM transactions WHERE id = ?").bind(id).first();
	if (row === null) throw new Error(`No transaction ${id}`);
	return row;
}

/** An agent session, with one event of this kind holding this body. */
async function insertEvent({
	orgId,
	kind,
	body,
}: {
	orgId: string;
	kind: string;
	body: string;
}): Promise<string> {
	const sessionId = crypto.randomUUID();
	const id = crypto.randomUUID();
	await env.DB.batch([
		env.DB.prepare(
			"INSERT INTO agent_sessions (id, org_id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
		).bind(sessionId, orgId, newUserId(), CREATED_AT, CREATED_AT),
		env.DB.prepare(
			"INSERT INTO agent_events (id, session_id, seq, kind, body, created_at) VALUES (?, ?, 1, ?, ?, ?)",
		).bind(id, sessionId, kind, body, CREATED_AT),
	]);
	return id;
}

/** An event's body, as 0054 left it. */
async function readBody(id: string): Promise<unknown> {
	return env.DB.prepare("SELECT body FROM agent_events WHERE id = ?").bind(id).first("body");
}

/** The application, with the job it is to. */
async function buildApplied() {
	const applied = await application();
	return { orgId: applied.orgId, jobId: applied.jobId, applicationId: applied.applicationId };
}

describe("0054_stage_names", () => {
	beforeEach(restoreOldTables);

	it("renames each charge's stage, keeping every other column", async () => {
		const applied = await buildApplied();
		const rows = [
			{ id: crypto.randomUUID(), stage: "candidate-analysis", after: "analysis" },
			{ id: crypto.randomUUID(), stage: "screening-interview", after: "screening" },
			{ id: crypto.randomUUID(), stage: "assessment", after: "assessment" },
			{ id: crypto.randomUUID(), stage: "technical-interview", after: "technical" },
		];
		for (const { id, stage } of rows)
			await insertCharge({ ...applied, id, stage, status: "settled" });

		await runMigration(MIGRATION);

		for (const { id, after } of rows)
			expect(await readTransaction(id)).toEqual({
				id,
				org_id: applied.orgId,
				kind: "charge",
				source: "system",
				status: "settled",
				amount: CHARGE_AMOUNT,
				gateway: null,
				gateway_reference: null,
				actor_id: null,
				note: null,
				job_id: applied.jobId,
				application_id: applied.applicationId,
				stage: after,
				created_at: CREATED_AT,
				resolved_at: RESOLVED_AT,
			});
		expect(rows.map(({ after }) => after)).toEqual([...STAGES]);
	});

	it("renames a cancelled charge too, its status and its time kept", async () => {
		const applied = await buildApplied();
		const id = crypto.randomUUID();
		await insertCharge({ ...applied, id, stage: "screening-interview", status: "cancelled" });

		await runMigration(MIGRATION);

		expect(await readTransaction(id)).toMatchObject({
			stage: "screening",
			status: "cancelled",
			resolved_at: RESOLVED_AT,
		});
	});

	it("leaves a grant with no stage", async () => {
		const id = crypto.randomUUID();
		const orgId = newOrgId();
		const actorId = newUserId();
		await env.DB.prepare(
			`INSERT INTO transactions
				(id, org_id, kind, source, status, amount, actor_id, note, created_at, resolved_at)
			VALUES (?, ?, 'grant', 'admin', 'settled', ?, ?, 'Pilot', ?, ?)`,
		)
			.bind(id, orgId, GRANT_AMOUNT, actorId, CREATED_AT, RESOLVED_AT)
			.run();

		await runMigration(MIGRATION);

		expect(await readTransaction(id)).toMatchObject({
			kind: "grant",
			stage: null,
			amount: GRANT_AMOUNT,
			actor_id: actorId,
			note: "Pilot",
		});
	});

	it("leaves none of the tables it touches a CHECK, as zod holds their rules", async () => {
		await runMigration(MIGRATION);

		const { results } = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('transactions', 'job_budgets', 'agent_events') AND sql LIKE '%CHECK%'",
		).all();

		expect(results).toEqual([]);
	});

	it("makes every index again", async () => {
		await runMigration(MIGRATION);

		const { results } = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'transactions' AND sql IS NOT NULL ORDER BY name",
		).all();

		expect(results.map(({ name }) => name)).toEqual(INDEXES);
	});

	it("still refuses a second live charge for one application's stage, once one is cancelled", async () => {
		const applied = await buildApplied();
		await insertCharge({
			...applied,
			id: crypto.randomUUID(),
			stage: "candidate-analysis",
			status: "cancelled",
		});
		await insertCharge({
			...applied,
			id: crypto.randomUUID(),
			stage: "candidate-analysis",
			status: "settled",
		});

		await runMigration(MIGRATION);

		await expect(
			insertCharge({
				...applied,
				id: crypto.randomUUID(),
				stage: "analysis",
				status: "pending",
			}),
		).rejects.toThrow(/UNIQUE/);
	});

	it("renames each stage of a job's budget, keeping its cap", async () => {
		const { jobId } = await buildApplied();
		await env.DB.prepare(
			"INSERT INTO job_budgets (job_id, stage, max_candidates, updated_at) VALUES (?, 'candidate-analysis', ?, ?), (?, 'assessment', ?, ?)",
		)
			.bind(jobId, MAX_CANDIDATES, CREATED_AT, jobId, MAX_CANDIDATES, CREATED_AT)
			.run();

		await runMigration(MIGRATION);

		const { results } = await env.DB.prepare(
			"SELECT stage, max_candidates FROM job_budgets WHERE job_id = ? ORDER BY stage",
		)
			.bind(jobId)
			.all();
		expect(results).toEqual([
			{ stage: "analysis", max_candidates: MAX_CANDIDATES },
			{ stage: "assessment", max_candidates: MAX_CANDIDATES },
		]);
	});

	it("renames the caps a saved job block and tool call hold, so a session still opens", async () => {
		const orgId = newOrgId();
		const caps = JSON.stringify({
			"candidate-analysis": 150,
			"screening-interview": null,
			assessment: 15,
			"technical-interview": null,
		});
		const job = await insertEvent({ orgId, kind: "job", body: `{"job":{"budget":${caps}}}` });
		const call = await insertEvent({
			orgId,
			kind: "tool-call",
			body: `{"callId":"toolu_01","tool":"set-budget","input":${caps}}`,
		});
		const renamed = JSON.stringify({
			analysis: 150,
			screening: null,
			assessment: 15,
			technical: null,
		});

		await runMigration(MIGRATION);

		expect(await readBody(job)).toBe(`{"job":{"budget":${renamed}}}`);
		expect(await readBody(call)).toBe(
			`{"callId":"toolu_01","tool":"set-budget","input":${renamed}}`,
		);
	});

	it("leaves what the people in a session wrote", async () => {
		const body = '{"text":"what does candidate-analysis cost?"}';
		const message = await insertEvent({ orgId: newOrgId(), kind: "user-message", body });

		await runMigration(MIGRATION);

		expect(await readBody(message)).toBe(body);
	});
});
