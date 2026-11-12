import {
	newVaultAccessId,
	newVaultEntryId,
	newVaultTokenId,
	type UserId,
	UserIdSchema,
	type VaultEntryId,
	VaultEntryIdSchema,
	type VaultTokenId,
	VaultTokenIdSchema,
} from "@xhire/common";
import {
	type Compilable,
	type Expression,
	expressionBuilder,
	type Selectable,
	type SqlBool,
	type Updateable,
} from "kysely";
import { z } from "zod";

import { hashToken, newToken, seal, unseal } from "@/cipher";
import { batch, db, rowid, type Tables } from "@/db";
import {
	type NewVaultEntry,
	NewVaultEntrySchema,
	type NewVaultToken,
	NewVaultTokenSchema,
	VAULT_ENVS,
	type VaultAccess,
	VaultAccessRowSchema,
	VaultAccessSchema,
	type VaultAction,
	type VaultChange,
	VaultChangeSchema,
	type VaultEntry,
	VaultEntrySchema,
	VaultEntryWorkspacesSchema,
	type VaultEnv,
	type VaultFilter,
	VaultFilterSchema,
	type VaultKind,
	VaultNameSchema,
	type VaultOrigin,
	VaultOriginSchema,
	type VaultPull,
	VaultPullNamesSchema,
	VaultPullSchema,
	type VaultToken,
	VaultTokenSchema,
	type VaultWorkspace,
	VaultWorkspaceNameSchema,
	VaultWorkspaceSchema,
} from "@/schemas/vault";

/**
 * Our vault (vault_entries, vault_workspaces, vault_entry_workspaces, vault_tokens,
 * vault_token_envs, vault_access; see migrations/0027_vault.sql, 0028_vault_workspaces.sql,
 * 0037_vault_token_envs.sql and 0068_vault_reveal.sql): each environment's settings, encrypted
 * under the key the caller gives (cipher.ts, from VAULT_KEY), each for some of the workspaces our
 * admins declare or for every one,
 * the tokens that pull them, each from one environment or several, and the log of every access.
 *
 * A workspace never has two values for one name: an environment holds a name once for every
 * workspace, and in entries for some whose workspaces do not overlap. The database holds the
 * first (a unique index); the second spans rows no constraint sees, so every write here checks it
 * first (clashes()), and two admins writing the same name at the same moment could still slip
 * past it.
 *
 * Every method that reads or changes the vault logs it, with who and where from: a change in the
 * same batch as its log row, so one is never written without the other; a read after its log row
 * is written, so no value is read unlogged. The log keeps the last LOG_RETENTION_DAYS: each batch
 * that logs also deletes what is older (logged()), so it never needs a job of its own. An admin's
 * methods take their user id and origin:
 *
 *   const key = await vaultKey(env.VAULT_KEY);
 *   await vault.create({ entry: { env: "local", name: "LIVEKIT_URL", workspaces: ["agents"],
 *     kind: "variable", value: "ws://livekit:7880", note: null }, key, userId, origin });
 *   await vault.pull({ token: "xv_3fA9…", env: "local", workspace: "agents",
 *     names: ["LIVEKIT_URL"], key, origin })
 *   → { env: "local", workspace: "agents", values: { LIVEKIT_URL: "ws://livekit:7880" },
 *       kinds: { LIVEKIT_URL: "variable" } }
 */
export class Vault {
	/**
	 * The environment's entries, by name, the one for every workspace first, as the admin pages list
	 * them: a variable's value, a secret's hint, and the workspaces each is for. Logged as the
	 * admin's view of the environment.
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
		const [rows, workspaces] = await Promise.all([
			db
				.selectFrom("vaultEntries")
				.selectAll()
				.where("env", "=", where)
				.orderBy("name")
				.orderBy("scoped")
				.orderBy("createdAt")
				.execute(),
			workspacesIn(where),
		]);
		return Promise.all(rows.map((row) => entryOf({ row, workspaces, key })));
	}

	/**
	 * The entry's value, as the admin reads it on /admin/vault, a secret's too: logged as their
	 * reveal before it is opened, so no value is read unlogged; null, logging nothing, when there is
	 * no such entry.
	 *   DIGITALOCEAN_TOKEN "dop_v1_…d242" → reveal({ id, … }) → "dop_v1_…d242", logged as a reveal
	 */
	async reveal({
		id,
		key,
		userId,
		origin,
	}: {
		id: VaultEntryId;
		key: CryptoKey;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<string | null> {
		const found = await byId(VaultEntryIdSchema.parse(id)).selectAll().executeTakeFirst();
		if (found === undefined) return null;
		await logged([record({ action: "reveal", userId, env: found.env, name: found.name, origin })]);
		return unseal({ key, slot: found, sealed: found.sealed });
	}

	/**
	 * Adds the entry, as the admin, and gives it; "taken" when one of its workspaces already has a
	 * value for its name in its environment (or, for every workspace, when one is for every
	 * workspace already). Its workspaces must be declared.
	 */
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
	}): Promise<VaultEntry | "taken"> {
		const { env, name, workspaces, kind, value, note } = NewVaultEntrySchema.parse(entry);
		if (await clashes({ env, name, workspaces, except: null })) return "taken";
		const id = newVaultEntryId();
		const now = Date.now();
		await logged([
			db.insertInto("vaultEntries").values({
				id,
				env,
				name,
				scoped: scopedOf(workspaces),
				kind,
				sealed: await seal({ key, slot: { env, name }, value }),
				note,
				createdBy: userId,
				createdAt: now,
				updatedBy: userId,
				updatedAt: now,
			}),
			...workspaces.map((workspace) =>
				db.insertInto("vaultEntryWorkspaces").values({ entryId: id, workspace }),
			),
			record({ action: "create", userId, env, name, origin }),
		]);
		return this.entry({ id, key });
	}

	/**
	 * Changes the entry's name, value, note, workspaces, or some of them, as the admin, and gives
	 * it; "missing" when there is no such entry, "taken" when, under its new name or in its new
	 * workspaces, one of them already has a value for that name. Its kind stays as it is.
	 *
	 * A new name moves the value with it, sealed again under the new name, as a value is bound to
	 * its slot (cipher.ts), and is written over the log's past rows for the old name in the
	 * environment, so the entry's history reads under the name it has now.
	 *   DO_TOKEN in production, renamed DIGITALOCEAN_TOKEN → its value kept, and every logged
	 *   access to production's DO_TOKEN now names DIGITALOCEAN_TOKEN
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
	}): Promise<VaultEntry | "missing" | "taken"> {
		const parsed = VaultChangeSchema.parse(change);
		const { id, value, note, workspaces } = parsed;
		const found = await byId(id).selectAll().executeTakeFirst();
		if (found === undefined) return "missing";
		const env = found.env;

		/** The name it has after the change: the new one, else the one it has. */
		const name = nameAfter({ entry: found, name: parsed.name });

		const taken = await clashesAfter({ entry: found, name, workspaces });
		if (taken) return "taken";

		/** The columns that change: who changed it and when, then each field the change sets. */
		const fields: Updateable<Tables["vaultEntries"]> = { updatedBy: userId, updatedAt: Date.now() };
		if (name !== found.name) fields.name = name;
		const sealed = await resealed({ key, entry: found, name, value });
		if (sealed !== null) fields.sealed = sealed;
		if (note !== undefined) fields.note = note;
		if (workspaces !== undefined) fields.scoped = scopedOf(workspaces);

		/**
		 * The log is written only while the entry is there: one removed since it was read changes
		 * nothing, so nothing is logged or renamed for it.
		 */
		const there = exists(byId(id).select("id"));
		await logged([
			...renamedInLog({ env, from: found.name, to: name, when: there }),
			record({ action: "update", userId, env, name, origin, when: there }),
			db.updateTable("vaultEntries").set(fields).where("id", "=", id),
			...movedTo({ id, workspaces }),
		]);
		return this.entry({ id, key });
	}

	/** Removes the entry, as the admin, and the workspaces it was for; false when there is none. */
	async remove({
		id,
		userId,
		origin,
	}: {
		id: VaultEntryId;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<boolean> {
		const found = await byId(VaultEntryIdSchema.parse(id)).selectAll().executeTakeFirst();
		if (found === undefined) return false;
		const { env, name } = found;
		const [, , removed] = await logged([
			record({ action: "delete", userId, env, name, origin, when: exists(byId(id).select("id")) }),
			db.deleteFrom("vaultEntryWorkspaces").where("entryId", "=", id),
			db.deleteFrom("vaultEntries").where("id", "=", id),
		]);
		return removed !== undefined && removed.changes > 0;
	}

	/**
	 * Where an entry for the name and exactly these workspaces is in the environment: its id when
	 * there is one, "free" when one can be added, "taken" when another entry of the name is for some
	 * of them. How an import decides, for each setting, whether to add or replace.
	 *   LIVEKIT_URL for agents there: agents → { id }; web → "free"; agents, web → "taken"
	 */
	async locate({
		env,
		name,
		workspaces,
	}: {
		env: VaultEnv;
		name: string;
		workspaces: readonly string[];
	}): Promise<{ id: VaultEntryId } | "free" | "taken"> {
		const where = z.enum(VAULT_ENVS).parse(env);
		const wanted = VaultEntryWorkspacesSchema.parse(workspaces);
		const [rows, taken] = await Promise.all([
			db
				.selectFrom("vaultEntries")
				.select("id")
				.where("env", "=", where)
				.where("name", "=", VaultNameSchema.parse(name))
				.execute(),
			workspacesIn(where),
		]);
		const same = rows.find((row) => sameWorkspaces(workspacesOf(taken, row.id), wanted));
		if (same !== undefined) return { id: VaultEntryIdSchema.parse(same.id) };
		if (await clashes({ env: where, name, workspaces: wanted, except: null })) return "taken";
		return "free";
	}

	/** Every workspace our admins declared, by name. */
	async workspaces(): Promise<VaultWorkspace[]> {
		const rows = await db.selectFrom("vaultWorkspaces").selectAll().orderBy("name").execute();
		return rows.map((row) => VaultWorkspaceSchema.parse(row));
	}

	/**
	 * Declares a workspace, as the admin, in every environment, and gives it; null when there is
	 * one by its name.
	 */
	async createWorkspace({
		name,
		userId,
		origin,
	}: {
		name: string;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<VaultWorkspace | null> {
		const workspace = VaultWorkspaceNameSchema.parse(name);
		const [, inserted] = await logged([
			// Before the insert, so it sees whether the workspace was already there.
			record({
				action: "create-workspace",
				userId,
				workspace,
				origin,
				when: notExists(declared(workspace).select("name")),
			}),
			db
				.insertInto("vaultWorkspaces")
				.values({ name: workspace, createdBy: userId, createdAt: Date.now() })
				.onConflict((conflict) => conflict.column("name").doNothing()),
		]);
		if (inserted === undefined || inserted.changes === 0) return null;
		const row = await declared(workspace).selectAll().executeTakeFirstOrThrow();
		return VaultWorkspaceSchema.parse(row);
	}

	/**
	 * Removes a workspace, as the admin: "removed"; "in-use" while any entry is for it, which must
	 * stop being first; "missing" when there is no such workspace.
	 */
	async removeWorkspace({
		name,
		userId,
		origin,
	}: {
		name: string;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<"removed" | "in-use" | "missing"> {
		const workspace = VaultWorkspaceNameSchema.parse(name);
		const used = await db
			.selectFrom("vaultEntryWorkspaces")
			.select("entryId")
			.where("workspace", "=", workspace)
			.executeTakeFirst();
		if (used !== undefined) return "in-use";
		const [, removed] = await logged([
			record({
				action: "delete-workspace",
				userId,
				workspace,
				origin,
				when: exists(declared(workspace).select("name")),
			}),
			db.deleteFrom("vaultWorkspaces").where("name", "=", workspace),
		]);
		if (removed === undefined || removed.changes === 0) return "missing";
		return "removed";
	}

	/** Every token, the newest first, revoked ones too, each with the environments it pulls. */
	async tokens(): Promise<VaultToken[]> {
		const [rows, envs] = await Promise.all([
			db
				.selectFrom("vaultTokens")
				.selectAll()
				.orderBy("createdAt", "desc")
				.orderBy(rowid, "desc")
				.execute(),
			db.selectFrom("vaultTokenEnvs").selectAll().execute(),
		]);
		return rows.map((row) => tokenOf({ row, envs: envsOf({ rows: envs, tokenId: row.id }) }));
	}

	/**
	 * Makes a token for the environments, as the admin, and gives it with the token itself: the
	 * only time that is shown, as only its hash is kept. Logged once in each environment, so each
	 * one's log shows who can pull from it.
	 *   createToken({ token: { name: "Ahmed's laptop", envs: ["local", "production"] }, … })
	 *   → { token: { envs: ["production", "local"], hint: "xv_3fA9kQ2z", … }, secret: "xv_3fA9…" }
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
		const { name, envs } = NewVaultTokenSchema.parse(token);
		const { token: secret, hint } = newToken();
		const id = newVaultTokenId();
		await logged([
			db.insertInto("vaultTokens").values({
				id,
				name,
				hash: await hashToken(secret),
				hint,
				createdBy: userId,
				createdAt: Date.now(),
			}),
			...envs.map((env) => db.insertInto("vaultTokenEnvs").values({ tokenId: id, env })),
			...envs.map((env) => record({ action: "create-token", userId, tokenId: id, env, origin })),
		]);
		return { token: await this.token(id), secret };
	}

	/**
	 * Revokes the token, as the admin, in every environment it pulls, and gives it; null when there
	 * is no such token. Logged once in each of them; revoking one already revoked changes nothing,
	 * and logs nothing.
	 */
	async revokeToken({
		id,
		userId,
		origin,
	}: {
		id: VaultTokenId;
		userId: UserId;
		origin: VaultOrigin;
	}): Promise<VaultToken | null> {
		const tokenId = VaultTokenIdSchema.parse(id);
		const found = await db
			.selectFrom("vaultTokens")
			.select("id")
			.where("id", "=", tokenId)
			.executeTakeFirst();
		if (found === undefined) return null;
		const { envs } = await this.token(tokenId);
		const live = db
			.selectFrom("vaultTokens")
			.select("id")
			.where("id", "=", tokenId)
			.where("revokedAt", "is", null);
		await logged([
			...envs.map((env) =>
				record({ action: "revoke-token", userId, tokenId, env, origin, when: exists(live) }),
			),
			db
				.updateTable("vaultTokens")
				.set({ revokedBy: userId, revokedAt: Date.now() })
				.where("id", "=", tokenId)
				.where("revokedAt", "is", null),
		]);
		return this.token(tokenId);
	}

	/**
	 * The values of the named entries in one of the token's environments, for one workspace,
	 * secrets too, with each one's kind: how ./start.sh fills each env file, asking for local, its
	 * folder's workspace and the names the file declares, and how a release pulls production's.
	 * Each name gets the entry's for that workspace, else the one for every workspace; a pull for
	 * no workspace (null) gets only those. A name with neither is left out. Each entry pulled is
	 * logged, under the token and with the environment and workspace, before any is read; a pull
	 * that finds none is logged once, with no name.
	 *
	 * The environment may be left out (null) when the token pulls only one; a token pulling several
	 * then gets "ambiguous", logged as nothing, as nothing was read. An unknown or revoked token, or
	 * one that does not pull the environment asked for, gets null, and the attempt is logged as a
	 * denial.
	 *
	 *   LIVEKIT_URL for every workspace "ws://localhost:7880", for agents "ws://livekit:7880"
	 *   pull({ env: "local", workspace: "agents", names: ["LIVEKIT_URL"] })
	 *     → { values: { LIVEKIT_URL: "ws://livekit:7880" }, kinds: { LIVEKIT_URL: "variable" }, … }
	 *   pull({ env: "local", workspace: "web", … }) → { values: { LIVEKIT_URL: "ws://localhost:7880" }, … }
	 *   a token for local only:         pull({ env: null, … })         → local's, as above
	 *   a token for local, production:  pull({ env: null, … })         → "ambiguous"
	 *   a token for local only:         pull({ env: "production", … }) → null
	 *   pull({ token: "xv_nope", … })                                  → null
	 */
	async pull({
		token,
		env,
		workspace,
		names,
		key,
		origin,
	}: {
		token: string;
		env: VaultEnv | null;
		workspace: string | null;
		names: readonly string[];
		key: CryptoKey;
		origin: VaultOrigin;
	}): Promise<VaultPull | "ambiguous" | null> {
		const wanted = new Set(VaultPullNamesSchema.parse(names));
		const asked = VaultWorkspaceNameSchema.nullable().parse(workspace);
		const askedEnv = z.enum(VAULT_ENVS).nullable().parse(env);

		/**
		 * The token, and the environment it pulls: the one asked for, else its only one. Refused
		 * when unknown, revoked, or not pulling that environment, logged under the environment it
		 * would have pulled (null when that cannot be told).
		 */
		const found = await db
			.selectFrom("vaultTokens")
			.select(["id", "revokedAt"])
			.where("hash", "=", await hashToken(z.string().parse(token)))
			.executeTakeFirst();
		if (found === undefined) return deny({ tokenId: null, env: askedEnv, origin });
		const tokenId = VaultTokenIdSchema.parse(found.id);
		const { envs } = await this.token(tokenId);
		const pulling = askedEnv ?? soleOf(envs);
		if (found.revokedAt !== null) return deny({ tokenId, env: pulling, origin });
		if (pulling === null) return "ambiguous";
		if (!envs.includes(pulling)) return deny({ tokenId, env: pulling, origin });

		/** The entry each name gets in that environment, for the workspace. */
		const [rows, workspaces] = await Promise.all([
			db
				.selectFrom("vaultEntries")
				.select(["id", "name", "kind", "sealed"])
				.where("env", "=", pulling)
				.orderBy("name")
				.execute(),
			workspacesIn(pulling),
		]);
		// Filtered here rather than in SQL: D1 binds at most 100 parameters to a query.
		const chosen = [...wanted]
			.sort()
			.map((name) => chosenFor({ name, workspace: asked, rows, workspaces }))
			.filter((row) => row !== null);

		// Logged before any value is opened: a pull whose log fails gives nothing.
		await logged([
			db.updateTable("vaultTokens").set({ lastUsedAt: Date.now() }).where("id", "=", tokenId),
			...pulled(chosen).map((name) =>
				record({ action: "pull", tokenId, env: pulling, name, workspace: asked, origin }),
			),
		]);

		/** Each entry's value, opened, and its kind, by name. */
		const values = await Promise.all(
			chosen.map(async ({ name, sealed }) => [
				name,
				await unseal({ key, slot: { env: pulling, name }, sealed }),
			]),
		);
		const kinds = chosen.map(({ name, kind }) => [name, kind]);
		return VaultPullSchema.parse({
			env: pulling,
			workspace: asked,
			values: Object.fromEntries(values),
			kinds: Object.fromEntries(kinds),
		});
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

	/**
	 * The entry just written, by its id, as the admin pages see it; throws when it is gone, which only
	 * another admin removing it that very moment could make so.
	 */
	private async entry({ id, key }: { id: VaultEntryId; key: CryptoKey }): Promise<VaultEntry> {
		const row = await byId(id).selectAll().executeTakeFirstOrThrow();
		return entryOf({ row, workspaces: await workspacesIn(row.env), key });
	}

	/** The token by its id, with its environments; throws when there is none. */
	private async token(id: VaultTokenId): Promise<VaultToken> {
		const [row, envs] = await Promise.all([
			db.selectFrom("vaultTokens").selectAll().where("id", "=", id).executeTakeFirstOrThrow(),
			db.selectFrom("vaultTokenEnvs").selectAll().where("tokenId", "=", id).execute(),
		]);
		return tokenOf({ row, envs: envsOf({ rows: envs, tokenId: id }) });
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
	tokenId?: VaultTokenId | null;
	env?: VaultEnv | null;
	name?: string | null;
	workspace?: string | null;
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
	"workspace",
	"ip",
	"country",
	"userAgent",
	"ray",
	"createdAt",
] as const;

/**
 * The statement that logs the access, its row held to the log's rules (VaultAccessRowSchema): a
 * pull by an admin, say, throws before anything is written. With `when`, it is an INSERT … SELECT
 * that inserts only when the condition holds, so a batch logs a change only if it is made:
 *   record({ action: "delete", …, when: exists(entry) })  → logged only if the entry was there
 */
function record({ action, userId, tokenId, env, name, workspace, origin, when }: Logged) {
	const row: Selectable<Tables["vaultAccess"]> = VaultAccessRowSchema.parse({
		id: newVaultAccessId(),
		action,
		userId: userOf(userId),
		tokenId: orNull(tokenId),
		env: orNull(env),
		name: orNull(name),
		workspace: orNull(workspace),
		...VaultOriginSchema.parse(origin),
		createdAt: Date.now(),
	});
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
	tokenId: VaultTokenId | null;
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

/** Whether the query finds no row, as a condition for record()'s `when`. */
function notExists(query: Compilable & Expression<unknown>): Expression<SqlBool> {
	return expressionBuilder<Tables, never>().not(exists(query));
}

/** The entry by its id, to select from or test for. */
function byId(id: VaultEntryId) {
	return db.selectFrom("vaultEntries").where("id", "=", id);
}

/** The declared workspace by its name, to select from or test for. */
function declared(name: string) {
	return db.selectFrom("vaultWorkspaces").where("name", "=", name);
}

/** The scoped column for an entry for these workspaces: 1 for some, 0 for every one (none). */
function scopedOf(workspaces: readonly string[]): number {
	if (workspaces.length === 0) return 0;
	return 1;
}

/**
 * The workspaces of each entry in the environment, by the entry's id, by name; an entry for every
 * workspace has none, and is missing.
 *   { "3f2a…": ["engine", "web"], "9b1e…": ["agents"] }
 */
async function workspacesIn(env: VaultEnv): Promise<Map<string, string[]>> {
	const rows = await db
		.selectFrom("vaultEntryWorkspaces")
		.innerJoin("vaultEntries", "vaultEntries.id", "vaultEntryWorkspaces.entryId")
		.select(["vaultEntryWorkspaces.entryId", "vaultEntryWorkspaces.workspace"])
		.where("vaultEntries.env", "=", env)
		.orderBy("vaultEntryWorkspaces.workspace")
		.execute();
	return rows.reduce(
		(byEntry, { entryId, workspace }) =>
			byEntry.set(entryId, [...workspacesOf(byEntry, entryId), workspace]),
		new Map<string, string[]>(),
	);
}

/**
 * Whether two lists of workspaces, each sorted, are the same.
 *   ["engine", "web"], ["engine", "web"] → true;  ["web"], [] → false
 */
function sameWorkspaces(first: readonly string[], second: readonly string[]): boolean {
	return first.join(",") === second.join(",");
}

/** The entry's workspaces, from workspacesIn(); none (every workspace) when it is missing there. */
function workspacesOf(
	byEntry: ReadonlyMap<string, string[]>,
	id: Tables["vaultEntries"]["id"],
): string[] {
	const workspaces = byEntry.get(id);
	if (workspaces === undefined) return [];
	return workspaces;
}

/**
 * Whether an entry for these workspaces would give one of them a second value for the name: an
 * entry for every workspace (none) clashes with another for every workspace; one for some, with
 * another for any of them. `except` is the entry being changed, which does not clash with itself.
 *   LIVEKIT_URL for agents there; adding LIVEKIT_URL for agents, web → clashes
 *   LIVEKIT_URL for agents there; adding LIVEKIT_URL for every workspace → does not
 */
async function clashes({
	env,
	name,
	workspaces,
	except,
}: {
	env: VaultEnv;
	name: string;
	workspaces: readonly string[];
	except: string | null;
}): Promise<boolean> {
	const others = (
		await db
			.selectFrom("vaultEntries")
			.select(["id", "scoped"])
			.where("env", "=", env)
			.where("name", "=", name)
			.execute()
	).filter((row) => row.id !== except);
	if (workspaces.length === 0) return others.some((row) => row.scoped === 0);
	const taken = await workspacesIn(env);
	return others.some((row) =>
		workspacesOf(taken, row.id).some((workspace) => workspaces.includes(workspace)),
	);
}

/**
 * The statements moving an entry to new workspaces: its old ones removed, the new ones added;
 * none when its workspaces stay.
 */
function movedTo({ id, workspaces }: { id: VaultEntryId; workspaces: string[] | undefined }) {
	if (workspaces === undefined) return [];
	return [
		db.deleteFrom("vaultEntryWorkspaces").where("entryId", "=", id),
		...workspaces.map((workspace) =>
			db.insertInto("vaultEntryWorkspaces").values({ entryId: id, workspace }),
		),
	];
}

/** An entry's row, as a change reads it before making it. */
type EntryRow = Selectable<Tables["vaultEntries"]>;

/**
 * The name an entry has after a change: the one it sets, else the one it has.
 *   DO_TOKEN, renamed DIGITALOCEAN_TOKEN → DIGITALOCEAN_TOKEN;  DO_TOKEN, no name → DO_TOKEN
 */
function nameAfter({ entry, name }: { entry: EntryRow; name: string | undefined }): string {
	if (name === undefined) return entry.name;
	return name;
}

/**
 * Whether the entry, under its name and in its workspaces after a change, would give one of them
 * a second value for that name (clashes()). Only a new name or new workspaces can; a change of
 * neither is never checked.
 *   DO_TOKEN for infra, renamed LIVEKIT_URL while LIVEKIT_URL is for every workspace → false
 *   DO_TOKEN for infra, renamed LIVEKIT_URL while LIVEKIT_URL is for infra           → true
 */
async function clashesAfter({
	entry,
	name,
	workspaces,
}: {
	entry: EntryRow;
	name: string;
	workspaces: string[] | undefined;
}): Promise<boolean> {
	if (name === entry.name && workspaces === undefined) return false;
	const kept = await workspacesAfter({ entry, workspaces });
	return clashes({ env: entry.env, name, workspaces: kept, except: entry.id });
}

/** The workspaces an entry is for after a change: the ones it sets, else the ones it has. */
async function workspacesAfter({
	entry,
	workspaces,
}: {
	entry: EntryRow;
	workspaces: string[] | undefined;
}): Promise<string[]> {
	if (workspaces !== undefined) return workspaces;
	return workspacesOf(await workspacesIn(entry.env), entry.id);
}

/**
 * The entry's value as a change seals it: the new value under its name after the change; with no
 * new value but a new name, the value it has, opened under the old name and sealed under the new;
 * null when neither changes, keeping the sealed value as it is.
 *   value "sk-new"                    → "sk-new" sealed as production/DO_TOKEN
 *   DO_TOKEN renamed DIGITALOCEAN_TOKEN → its value sealed again as production/DIGITALOCEAN_TOKEN
 *   a note alone                      → null
 */
async function resealed({
	key,
	entry,
	name,
	value,
}: {
	key: CryptoKey;
	entry: EntryRow;
	name: string;
	value: string | undefined;
}): Promise<string | null> {
	const slot = { env: entry.env, name };
	if (value !== undefined) return seal({ key, slot, value });
	if (name === entry.name) return null;
	const kept = await unseal({ key, slot: entry, sealed: entry.sealed });
	return seal({ key, slot, value: kept });
}

/**
 * The statement writing a new name over the log's rows for the old one in the environment, while
 * `when` holds; none when the name stays. Every entry of that name there shares those rows, so a
 * name some workspaces hold apart moves its others' history with it.
 *   production's DO_TOKEN renamed DIGITALOCEAN_TOKEN → its views, reveals, pulls and changes there
 *   now name DIGITALOCEAN_TOKEN; staging's DO_TOKEN keeps its own
 */
function renamedInLog({
	env,
	from,
	to,
	when,
}: {
	env: VaultEnv;
	from: string;
	to: string;
	when: Expression<SqlBool>;
}) {
	if (from === to) return [];
	return [
		db
			.updateTable("vaultAccess")
			.set({ name: to })
			.where("env", "=", env)
			.where("name", "=", from)
			.where(when),
	];
}

/** An entry as a pull reads it: enough to choose it, open it, and say its kind. */
type PulledRow = {
	id: Tables["vaultEntries"]["id"];
	name: string;
	kind: VaultKind;
	sealed: string;
};

/**
 * The entry a pull gives a workspace for the name: the one for that workspace, else the one for
 * every workspace; null when there is neither.
 */
function chosenFor({
	name,
	workspace,
	rows,
	workspaces,
}: {
	name: string;
	workspace: string | null;
	rows: PulledRow[];
	workspaces: Map<string, string[]>;
}): PulledRow | null {
	const named = rows.filter((row) => row.name === name);
	const own = named.find(
		(row) => workspace !== null && workspaces.get(row.id)?.includes(workspace),
	);
	if (own !== undefined) return own;
	const everyone = named.find((row) => !workspaces.has(row.id));
	if (everyone !== undefined) return everyone;
	return null;
}

/**
 * The names a pull logs: each entry's pulled, or one null for a pull that found none, so even that
 * is on record.
 */
function pulled(rows: { name: string }[]): (string | null)[] {
	if (rows.length === 0) return [null];
	return rows.map((row) => row.name);
}

/**
 * An entry as the admin pages see it: a variable's value; a secret's hint, its value never leaving
 * this function; and the workspaces it is for.
 */
async function entryOf({
	row: { sealed, scoped: _, ...row },
	workspaces,
	key,
}: {
	row: Selectable<Tables["vaultEntries"]>;
	workspaces: Map<string, string[]>;
	key: CryptoKey;
}): Promise<VaultEntry> {
	const value = await unseal({ key, slot: row, sealed });
	const entry = { ...row, workspaces: workspacesOf(workspaces, row.id) };
	if (row.kind === "secret")
		return VaultEntrySchema.parse({ ...entry, value: null, hint: hintOf(value) });
	return VaultEntrySchema.parse({ ...entry, value, hint: null });
}

/** How many of a secret's last characters its hint shows. */
const HINT_CHARACTERS = 4;

/**
 * The shortest secret that gets a hint: 4 characters of a shorter one would give away too much.
 */
const MIN_HINTED_LENGTH = 16;

/**
 * A secret's hint: its last HINT_CHARACTERS, when it is long enough.
 *   "sk-ant-api03-…-a1b2" (100 characters) → "a1b2"
 *   "hunter2" (7)                          → null
 */
function hintOf(secret: string): string | null {
	if (secret.length < MIN_HINTED_LENGTH) return null;
	return secret.slice(-HINT_CHARACTERS);
}

/** A token as the admin pages see it, with the environments it pulls: never its hash. */
function tokenOf({
	row: { hash: _, ...row },
	envs,
}: {
	row: Selectable<Tables["vaultTokens"]>;
	envs: VaultEnv[];
}): VaultToken {
	return VaultTokenSchema.parse({ ...row, envs });
}

/**
 * The environments one token pulls, from vault_token_envs' rows.
 *   rows (9b1e…, local), (9b1e…, production), (4c7d…, production); 9b1e… → ["local", "production"]
 */
function envsOf({
	rows,
	tokenId,
}: {
	rows: Selectable<Tables["vaultTokenEnvs"]>[];
	tokenId: Tables["vaultTokenEnvs"]["tokenId"];
}): VaultEnv[] {
	return rows.filter((row) => row.tokenId === tokenId).map((row) => row.env);
}

/**
 * The environment a pull that names none gets: the token's only one; null when it pulls several.
 *   ["local"] → "local";  ["production", "local"] → null
 */
function soleOf(envs: readonly VaultEnv[]): VaultEnv | null {
	const [only, ...others] = envs;
	if (only === undefined || others.length > 0) return null;
	return only;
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
