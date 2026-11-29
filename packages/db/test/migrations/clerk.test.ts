import { env } from "cloudflare:workers";
import { application } from "@test/seed";
import { newOrgId } from "@xhire/common";
import { describe, expect, it } from "vitest";

/**
 * migrations/0075_clerk_ids.sql: rows written under Clerk's ids. Production's, our team's vault
 * and playground calls, move to new staff accounts for the same two people; preview's test
 * companies' hiring is deleted. The setup already applied it to an empty database, so each test
 * stores rows as those databases held them before it, and runs it again.
 */

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0075_clerk_ids.sql";

/** The two Clerk accounts production's rows name, and the accounts they move to. */
const AHMED = {
	clerk: "user_3KSW95o3SaurMGacYFuBuVdfREv",
	id: "b22763ae-7864-46b1-849d-f33a465ab0d5",
};
const GALAL = {
	clerk: "user_3Kyex7KL1ez35kkEPFN6mFg4rae",
	id: "24f62743-3ed2-48fd-8b87-73f8142fceab",
};

/** When the rows were written, in ms. */
const CREATED_AT = 1_000;

/** Runs a migration's statements against the test database, in one batch. */
async function runMigration(name: string): Promise<void> {
	const migration = env.TEST_MIGRATIONS.find((each) => each.name === name);
	if (migration === undefined) throw new Error(`No migration named ${name}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/**
 * Production's rows before 0075: an entry, a workspace and a call by Ahmed; a token by Galal that
 * Ahmed revoked; and the log reading the entry, once by each, once by the token alone.
 */
async function insertProductionRows(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO vault_entries (id, env, name, kind, sealed, created_by, created_at, updated_by, updated_at)
			VALUES ('entry', 'production', 'CLAUDE_KEY', 'secret', 'sealed', ?, ?, ?, ?)`,
		).bind(AHMED.clerk, CREATED_AT, AHMED.clerk, CREATED_AT),
		env.DB.prepare(
			"INSERT INTO vault_workspaces (name, created_by, created_at) VALUES ('engine', ?, ?)",
		).bind(AHMED.clerk, CREATED_AT),
		env.DB.prepare(
			`INSERT INTO vault_tokens (id, name, hash, hint, created_by, created_at, revoked_by, revoked_at)
			VALUES ('token', 'CI', 'hash', 'xv_…', ?, ?, ?, ?)`,
		).bind(GALAL.clerk, CREATED_AT, AHMED.clerk, CREATED_AT),
		env.DB.prepare(
			`INSERT INTO vault_access (id, action, user_id, created_at)
			VALUES ('by-ahmed', 'read', ?, ?), ('by-galal', 'read', ?, ?), ('by-token', 'pull', NULL, ?)`,
		).bind(AHMED.clerk, CREATED_AT, GALAL.clerk, CREATED_AT, CREATED_AT),
		env.DB.prepare(
			`INSERT INTO playground_calls (id, created_by, locale, voice, created_at)
			VALUES ('call', ?, 'en', '{}', ?)`,
		).bind(AHMED.clerk, CREATED_AT),
	]);
}

/** One column of the row with this id, or of the workspace with this name. */
async function read(table: string, column: string, key: string): Promise<unknown> {
	const keyColumn = table === "vault_workspaces" ? "name" : "id";
	return env.DB.prepare(`SELECT ${column} FROM ${table} WHERE ${keyColumn} = ?`)
		.bind(key)
		.first(column);
}

/** The accounts with these ids, by email, as the migration made them. */
async function accounts(ids: readonly string[]) {
	const { results } = await env.DB.prepare(
		`SELECT id, email, type, password, email_verified_at FROM users WHERE id IN (?, ?) ORDER BY email`,
	)
		.bind(...ids)
		.all();
	return results;
}

describe("0075_clerk_ids", () => {
	it("moves production's rows to new staff accounts, verified, with no password", async () => {
		/** The setup ran it on an empty database, which got neither account. */
		expect(await accounts([AHMED.id, GALAL.id])).toEqual([]);
		await insertProductionRows();

		await runMigration(MIGRATION);

		expect(await accounts([AHMED.id, GALAL.id])).toEqual([
			{
				id: GALAL.id,
				email: "galalqassas0@gmail.com",
				type: "staff",
				password: null,
				email_verified_at: expect.any(Number),
			},
			{
				id: AHMED.id,
				email: "me@ahmedghait.com",
				type: "staff",
				password: null,
				email_verified_at: expect.any(Number),
			},
		]);
		expect(await read("vault_entries", "created_by", "entry")).toBe(AHMED.id);
		expect(await read("vault_entries", "updated_by", "entry")).toBe(AHMED.id);
		expect(await read("vault_workspaces", "created_by", "engine")).toBe(AHMED.id);
		expect(await read("vault_tokens", "created_by", "token")).toBe(GALAL.id);
		expect(await read("vault_tokens", "revoked_by", "token")).toBe(AHMED.id);
		expect(await read("vault_access", "user_id", "by-ahmed")).toBe(AHMED.id);
		expect(await read("vault_access", "user_id", "by-galal")).toBe(GALAL.id);
		expect(await read("vault_access", "user_id", "by-token")).toBeNull();
		expect(await read("playground_calls", "created_by", "call")).toBe(AHMED.id);

		/** Run again, as on a database it already moved: nothing left to move, no account made twice. */
		await runMigration(MIGRATION);
		expect(await accounts([AHMED.id, GALAL.id])).toHaveLength(2);
	});

	it("deletes a Clerk company's job and its applications, and keeps everyone else's", async () => {
		const legacy = await application();
		const kept = await application(newOrgId());
		await env.DB.prepare("UPDATE jobs SET org_id = 'org_3KSWDzb2buc60l3O3iYqZH37aFd' WHERE id = ?")
			.bind(legacy.jobId)
			.run();

		await runMigration(MIGRATION);

		expect(await read("jobs", "id", legacy.jobId)).toBeNull();
		expect(await read("applications", "id", legacy.applicationId)).toBeNull();
		expect(await read("jobs", "id", kept.jobId)).toBe(kept.jobId);
		expect(await read("applications", "id", kept.applicationId)).toBe(kept.applicationId);
	});
});
