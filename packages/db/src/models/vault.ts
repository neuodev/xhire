import { type UserId, UserIdSchema } from "@xhire/common";
import {
	type Compilable,
	type Expression,
	expressionBuilder,
	type Selectable,
	type SqlBool,
	type Updateable,
} from "kysely";
import { z } from "zod";

import { hashToken, newToken, randomValue, seal, unseal } from "@/cipher";
import { batch, db, rowid, type Tables } from "@/db";
import {
	type NewVaultEntry,
	NewVaultEntrySchema,
	type NewVaultToken,
	NewVaultTokenSchema,
	VAULT_ENVS,
	type VaultAccess,
	VaultAccessSchema,
	type VaultAction,
	type VaultChange,
	VaultChangeSchema,
	type VaultEntry,
	VaultEntrySchema,
	type VaultEnv,
	type VaultFilter,
	VaultFilterSchema,
	type VaultOrigin,
	VaultOriginSchema,
	type VaultPull,
	type VaultSlot,
	VaultSlotSchema,
	type VaultToken,
	VaultTokenSchema,
} from "@/schemas/vault";

/**
 * Our vault (vault_entries, vault_tokens, vault_access; see migrations/0027_vault.sql): each
 * environment's settings, encrypted under the key the caller gives (cipher.ts, from VAULT_KEY),
 * the tokens that pull them, and the log of every access.
 *
 * Every method that reads or changes the vault logs it, with who and where from: a change in the
 * same batch as its log row, so one is never written without the other; a read after its log row
 * is written, so no value is read unlogged. The log keeps the last LOG_RETENTION_DAYS: each batch
 * that logs also deletes what is older (logged()), so it never needs a job of its own. An admin's
 * methods take their user id and origin:
 *
 *   const key = await vaultKey(env.VAULT_KEY);
 *   await vault.create({ entry: { env: "local", name: "APP_URL", kind: "variable",
 *     value: "http://localhost:3000", note: null }, key, userId, origin });
 *   await vault.pull({ token: "xv_3fA9…", key, origin })
 *   → { env: "local", values: { APP_URL: "http://localhost:3000" } }
 */
export class Vault {
	/**
	 * The environment's entries, by name, as the admin pages list them: a variable's value, a
	 * secret's name only. Logged as the admin's view of the environment.
	 */
	async entries({
		env,
		key,
		userId,
		origin,
	}: {
		env: VaultEnv;
		key: CryptoKey;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<VaultEntry[]> {
		const where = z.enum(VAULT_ENVS).parse(env);
		await logged([record({ action: "view", userId, env: where, origin })]);
		const rows = await db
			.selectFrom("vaultEntries")
			.selectAll()
			.where("env", "=", where)
			.orderBy("name")
			.execute();
		return Promise.all(rows.map((row) => entryOf(row, key)));
	}

	/** Adds the entry, as the admin, and gives it; null when its environment has one by its name. */
	async create({
		entry,
		key,
		userId,
		origin,
	}: {
		entry: NewVaultEntry;
		key: CryptoKey;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<VaultEntry | null> {
		const { env, name, kind, value, note } = NewVaultEntrySchema.parse(entry);
		const id = crypto.randomUUID();
		const now = Date.now();
		const sealed = await seal({ key, slot: { env, name }, value });
		await logged([
			db
				.insertInto("vaultEntries")
				.values({
					id,
					env,
					name,
					kind,
					sealed,
					note,
					createdBy: userId,
					createdAt: now,
					updatedBy: userId,
					updatedAt: now,
				})
				.onConflict((conflict) => conflict.columns(["env", "name"]).doNothing()),
			record({
				action: "create",
				userId,
				env,
				name,
				origin,
				when: exists(db.selectFrom("vaultEntries").select("id").where("id", "=", id)),
			}),
		]);
		const row = await db
			.selectFrom("vaultEntries")
			.selectAll()
			.where("id", "=", id)
			.executeTakeFirst();
		if (row === undefined) return null;
		return entryOf(row, key);
	}

	/**
	 * Changes the entry's value, its note, or both, as the admin, and gives it; null when there is
	 * no such entry. Its kind stays as it is.
	 */
	async update({
		change,
		key,
		userId,
		origin,
	}: {
		change: VaultChange;
		key: CryptoKey;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<VaultEntry | null> {
		const { env, name, value, note } = VaultChangeSchema.parse(change);
		const fields: Updateable<Tables["vaultEntries"]> = { updatedBy: userId, updatedAt: Date.now() };
		if (value !== undefined) fields.sealed = await seal({ key, slot: { env, name }, value });
		if (note !== undefined) fields.note = note;
		await logged([
			record({
				action: "update",
				userId,
				env,
				name,
				origin,
				when: exists(slotted({ env, name }).select("id")),
			}),
			db.updateTable("vaultEntries").set(fields).where("env", "=", env).where("name", "=", name),
		]);
		const row = await slotted({ env, name }).selectAll().executeTakeFirst();
		if (row === undefined) return null;
		return entryOf(row, key);
	}

	/**
	 * Makes a fresh random value (cipher.ts's randomValue) for the entry, as the admin, and gives
	 * it with the entry: the only time it is shown. A new entry is a secret, with no note; an
	 * existing one keeps its kind and note.
	 */
	async generate({
		slot,
		key,
		userId,
		origin,
	}: {
		slot: VaultSlot;
		key: CryptoKey;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<{ entry: VaultEntry; value: string }> {
		const { env, name } = VaultSlotSchema.parse(slot);
		const value = randomValue();
		const sealed = await seal({ key, slot: { env, name }, value });
		const now = Date.now();
		await logged([
			db
				.insertInto("vaultEntries")
				.values({
					id: crypto.randomUUID(),
					env,
					name,
					kind: "secret",
					sealed,
					note: null,
					createdBy: userId,
					createdAt: now,
					updatedBy: userId,
					updatedAt: now,
				})
				.onConflict((conflict) =>
					conflict
						.columns(["env", "name"])
						.doUpdateSet({ sealed, updatedBy: userId, updatedAt: now }),
				),
			record({ action: "generate", userId, env, name, origin }),
		]);
		const row = await slotted({ env, name }).selectAll().executeTakeFirstOrThrow();
		return { entry: await entryOf(row, key), value };
	}

	/** Removes the entry, as the admin; false when there is no such entry. */
	async remove({
		slot,
		userId,
		origin,
	}: {
		slot: VaultSlot;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<boolean> {
		const { env, name } = VaultSlotSchema.parse(slot);
		const [, removed] = await logged([
			record({
				action: "delete",
				userId,
				env,
				name,
				origin,
				when: exists(slotted({ env, name }).select("id")),
			}),
			db.deleteFrom("vaultEntries").where("env", "=", env).where("name", "=", name),
		]);
		return removed !== undefined && removed.changes > 0;
	}

	/** Every token, the newest first, revoked ones too. */
	async tokens(): Promise<VaultToken[]> {
		const rows = await db
			.selectFrom("vaultTokens")
			.selectAll()
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return rows.map(tokenOf);
	}

	/**
	 * Makes a token for the environment, as the admin, and gives it with the token itself: the
	 * only time that is shown, as only its hash is kept.
	 */
	async createToken({
		token,
		userId,
		origin,
	}: {
		token: NewVaultToken;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<{ token: VaultToken; secret: string }> {
		const { name, env } = NewVaultTokenSchema.parse(token);
		const { token: secret, hint } = newToken();
		const id = crypto.randomUUID();
		await logged([
			db.insertInto("vaultTokens").values({
				id,
				name,
				env,
				hash: await hashToken(secret),
				hint,
				createdBy: userId,
				createdAt: Date.now(),
			}),
			record({ action: "create-token", userId, tokenId: id, env, origin }),
		]);
		const row = await db
			.selectFrom("vaultTokens")
			.selectAll()
			.where("id", "=", id)
			.executeTakeFirstOrThrow();
		return { token: tokenOf(row), secret };
	}

	/**
	 * Revokes the token, as the admin, and gives it; null when there is no such token. Revoking
	 * one already revoked changes nothing, and logs nothing.
	 */
	async revokeToken({
		id,
		userId,
		origin,
	}: {
		id: string;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<VaultToken | null> {
		const tokenId = z.uuid().parse(id);
		const found = await db
			.selectFrom("vaultTokens")
			.selectAll()
			.where("id", "=", tokenId)
			.executeTakeFirst();
		if (found === undefined) return null;
		const live = db
			.selectFrom("vaultTokens")
			.select("id")
			.where("id", "=", tokenId)
			.where("revokedAt", "is", null);
		await logged([
			record({
				action: "revoke-token",
				userId,
				tokenId,
				env: found.env,
				origin,
				when: exists(live),
			}),
			db
				.updateTable("vaultTokens")
				.set({ revokedBy: userId, revokedAt: Date.now() })
				.where("id", "=", tokenId)
				.where("revokedAt", "is", null),
		]);
		const row = await db
			.selectFrom("vaultTokens")
			.selectAll()
			.where("id", "=", tokenId)
			.executeTakeFirstOrThrow();
		return tokenOf(row);
	}

	/**
	 * Every entry's value in the token's environment, secrets too: how ./start.sh fills local env
	 * files. Each entry pulled is logged, under the token, before any is read; a pull of an empty
	 * environment is logged once, with no name. An unknown or revoked token gets null, and the
	 * attempt is logged as a denial.
	 *
	 *   pull({ token: "xv_3fA9…" }) → { env: "local", values: { APP_URL: "http://…", … } }
	 *   pull({ token: "xv_nope" })  → null
	 */
	async pull({
		token,
		key,
		origin,
	}: {
		token: string;
		key: CryptoKey;
		origin: VaultOrigin;
	}): Promise<VaultPull | null> {
		const found = await db
			.selectFrom("vaultTokens")
			.selectAll()
			.where("hash", "=", await hashToken(z.string().parse(token)))
			.executeTakeFirst();
		if (found === undefined) return deny({ tokenId: null, env: null, origin });
		if (found.revokedAt !== null) return deny({ tokenId: found.id, env: found.env, origin });
		const { id: tokenId, env } = found;
		const rows = await db
			.selectFrom("vaultEntries")
			.select(["name", "sealed"])
			.where("env", "=", env)
			.orderBy("name")
			.execute();
		// Logged before any value is opened: a pull whose log fails gives nothing.
		await logged([
			db.updateTable("vaultTokens").set({ lastUsedAt: Date.now() }).where("id", "=", tokenId),
			...pulled(rows).map((name) => record({ action: "pull", tokenId, env, name, origin })),
		]);
		const values = await Promise.all(
			rows.map(async ({ name, sealed }) => [
				name,
				await unseal({ key, slot: { env, name }, sealed }),
			]),
		);
		return { env, values: Object.fromEntries(values) };
	}

	/**
	 * A page of the log, the newest first, from 1, filtered by environment, action, or both, and
	 * whether a later page has more:
	 *   access({ filter: { env: "local", action: null }, page: 2 })
	 *   → the 51st to 100th of local's accesses, { …, more: true } when there is a 101st
	 */
	async access({
		filter,
		page,
	}: {
		filter: VaultFilter;
		page: number;
	}): Promise<{ accesses: VaultAccess[]; more: boolean }> {
		const { env, action } = VaultFilterSchema.parse(filter);
		const from = (z.number().int().positive().parse(page) - 1) * ACCESS_PAGE_SIZE;
		const rows = await db
			.selectFrom("vaultAccess")
			.selectAll()
			.where((eb) =>
				eb.and([
					...(env === null ? [] : [eb("env", "=", env)]),
					...(action === null ? [] : [eb("action", "=", action)]),
				]),
			)
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.limit(ACCESS_PAGE_SIZE + 1)
			.offset(from)
			.execute();
		return {
			accesses: rows.slice(0, ACCESS_PAGE_SIZE).map((row) => VaultAccessSchema.parse(row)),
			more: rows.length > ACCESS_PAGE_SIZE,
		};
	}
}

/** How many accesses one page of the log holds. */
export const ACCESS_PAGE_SIZE = 50;

/** How long the log keeps an access, in days: the last month. */
export const LOG_RETENTION_DAYS = 30;

/** A day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Runs the queries as one batch, the access they log among them, and deletes the accesses older
 * than LOG_RETENTION_DAYS in the same batch: the log rotates as it is written.
 *   an access logged on 20 Oct deletes every one from before 20 Sep
 * The queries' results come back in their order; the deletion's is last.
 */
function logged(queries: readonly Compilable[]) {
	const oldest = Date.now() - LOG_RETENTION_DAYS * DAY_MS;
	return batch([...queries, db.deleteFrom("vaultAccess").where("createdAt", "<", oldest)]);
}

/** One access to log: what was done, by whom, to what, from where. */
type Logged = {
	action: VaultAction;
	userId?: UserId;
	tokenId?: string | null;
	env?: VaultEnv | null;
	name?: string | null;
	origin: VaultOrigin;
	/** Logs it only when this holds as the statement runs: when the change it records happens. */
	when?: Expression<SqlBool>;
};

/** The vault_access columns, in the order record() selects them. */
const ACCESS_COLUMNS = [
	"id",
	"action",
	"userId",
	"tokenId",
	"env",
	"name",
	"ip",
	"country",
	"userAgent",
	"ray",
	"createdAt",
] as const;

/**
 * The statement that logs the access. With `when`, it is an INSERT … SELECT that inserts only
 * when the condition holds, so a batch logs a change only if it is made:
 *   record({ action: "delete", …, when: exists(entry) })  → logged only if the entry was there
 */
function record({ action, userId, tokenId, env, name, origin, when }: Logged) {
	const row: Selectable<Tables["vaultAccess"]> = {
		id: crypto.randomUUID(),
		action,
		userId: userOf(userId),
		tokenId: orNull(tokenId),
		env: orNull(env),
		name: orNull(name),
		...VaultOriginSchema.parse(origin),
		createdAt: Date.now(),
	};
	if (when === undefined) return db.insertInto("vaultAccess").values(row);
	return db
		.insertInto("vaultAccess")
		.columns(ACCESS_COLUMNS)
		.expression(
			db
				.selectNoFrom((eb) => ACCESS_COLUMNS.map((column) => eb.val(row[column]).as(column)))
				.where(when),
		);
}

/** Logs a refused pull, and gives the null the pull returns. */
async function deny({
	tokenId,
	env,
	origin,
}: {
	tokenId: string | null;
	env: VaultEnv | null;
	origin: VaultOrigin;
}): Promise<null> {
	await logged([record({ action: "deny", tokenId, env, origin })]);
	return null;
}

/** Whether the query finds a row, as a condition for record()'s `when`. */
function exists(query: Compilable & Expression<unknown>): Expression<SqlBool> {
	return expressionBuilder<Tables, never>().exists(query);
}

/** The entry in the slot, to select from or test for. */
function slotted({ env, name }: VaultSlot) {
	return db.selectFrom("vaultEntries").where("env", "=", env).where("name", "=", name);
}

/**
 * The names a pull logs: each entry's, or one null for an empty environment, so even a pull that
 * found nothing is on record.
 */
function pulled(rows: { name: string }[]): (string | null)[] {
	if (rows.length === 0) return [null];
	return rows.map((row) => row.name);
}

/** An entry as the admin pages see it: a variable's value opened, a secret's never. */
async function entryOf(
	{ sealed, ...row }: Selectable<Tables["vaultEntries"]>,
	key: CryptoKey,
): Promise<VaultEntry> {
	if (row.kind === "secret") return VaultEntrySchema.parse({ ...row, value: null });
	const value = await unseal({ key, slot: row, sealed });
	return VaultEntrySchema.parse({ ...row, value });
}

/** A token as the admin pages see it: never its hash. */
function tokenOf({ hash: _, ...row }: Selectable<Tables["vaultTokens"]>): VaultToken {
	return VaultTokenSchema.parse(row);
}

/** The admin's id as the log keeps it: checked, or null when a token acted. */
function userOf(userId: UserId | undefined): string | null {
	if (userId === undefined) return null;
	return UserIdSchema.parse(userId);
}

/** A field a record() leaves out, as the null the log keeps for it. */
function orNull<T>(value: T | null | undefined): T | null {
	if (value === undefined) return null;
	return value;
}
