import { newUserId } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { vaultKey } from "@/cipher";
import { db } from "@/db";
import { ACCESS_PAGE_SIZE, LOG_RETENTION_DAYS, Vault } from "@/models/vault";
import type { NewVaultEntry, VaultEnv, VaultFilter, VaultOrigin, VaultSlot } from "@/schemas/vault";

const vault = new Vault();

/** The key every test seals under. */
const key = await vaultKey("0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0");

/**
 * Where a request came from, with a fresh ray id: what the test finds its own log rows by, as
 * every test in this file shares one database.
 */
function origin(): VaultOrigin {
	return {
		ip: "197.34.1.20",
		country: "EG",
		userAgent: "curl/8.7.1",
		ray: crypto.randomUUID(),
	};
}

/** A name no other test uses: "KEY_3F9A…". */
function newName(): string {
	return `KEY_${crypto.randomUUID().replaceAll("-", "").toUpperCase()}`;
}

/** The log rows of one request, by its ray id, oldest first. */
function logOf(from: VaultOrigin) {
	return db
		.selectFrom("vaultAccess")
		.selectAll()
		.where("ray", "=", from.ray)
		.orderBy("createdAt")
		.execute();
}

/** Adds an entry under a fresh name, as a fresh admin. */
async function add({
	env = "local",
	kind = "variable",
	value = "http://localhost:3000",
}: {
	env?: VaultEnv;
	kind?: NewVaultEntry["kind"];
	value?: string;
} = {}) {
	const entry = await vault.create({
		entry: { env, name: newName(), kind, value, note: null },
		key,
		userId: newUserId(),
		origin: origin(),
	});
	if (entry === null) throw new Error("the entry should have been added");
	return entry;
}

/** Makes a token for the environment, as a fresh admin. */
function token(env: VaultEnv) {
	return vault.createToken({
		token: { name: "Ahmed's laptop", env },
		userId: newUserId(),
		origin: origin(),
	});
}

describe("Vault.create", () => {
	it("adds a variable, shows its value, and logs it as the admin's", async () => {
		const userId = newUserId();
		const from = origin();
		const name = newName();
		const entry = await vault.create({
			entry: {
				env: "staging",
				name,
				kind: "variable",
				value: "https://staging.xhire.net",
				note: "Web's origin",
			},
			key,
			userId,
			origin: from,
		});
		expect(entry).toMatchObject({
			env: "staging",
			name,
			kind: "variable",
			value: "https://staging.xhire.net",
			note: "Web's origin",
			createdBy: userId,
			updatedBy: userId,
		});
		expect(await logOf(from)).toMatchObject([
			{
				action: "create",
				userId,
				tokenId: null,
				env: "staging",
				name,
				ip: "197.34.1.20",
				country: "EG",
				userAgent: "curl/8.7.1",
			},
		]);
	});

	it("adds a secret without ever showing it, and keeps it encrypted", async () => {
		const entry = await add({ kind: "secret", value: "sk-ant-plain" });
		expect(entry.value).toBeNull();
		const row = await db
			.selectFrom("vaultEntries")
			.select("sealed")
			.where("id", "=", entry.id)
			.executeTakeFirstOrThrow();
		expect(row.sealed).not.toContain("sk-ant-plain");
	});

	it("adds nothing, and logs nothing, when the environment has the name", async () => {
		const entry = await add();
		const from = origin();
		const again = await vault.create({
			entry: { env: "local", name: entry.name, kind: "secret", value: "other", note: null },
			key,
			userId: newUserId(),
			origin: from,
		});
		expect(again).toBeNull();
		expect(await logOf(from)).toEqual([]);
	});

	it("takes the same name in another environment", async () => {
		const entry = await add({ env: "local" });
		const other = await vault.create({
			entry: {
				env: "production",
				name: entry.name,
				kind: "variable",
				value: "https://xhire.net",
				note: null,
			},
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(other).toMatchObject({
			env: "production",
			name: entry.name,
			value: "https://xhire.net",
		});
	});

	it.each([
		["a lower case name", { name: "app_url" }],
		["a value with a line break", { value: "one\ntwo" }],
		["an empty value", { value: "" }],
	])("refuses %s", async (_, wrong) => {
		const entry: NewVaultEntry = {
			env: "local",
			name: newName(),
			kind: "variable",
			value: "v",
			note: null,
			...wrong,
		};
		await expect(
			vault.create({ entry, key, userId: newUserId(), origin: origin() }),
		).rejects.toThrow();
	});
});

describe("Vault.entries", () => {
	it("lists the environment's entries by name, variables' values only, and logs the view", async () => {
		const secret = await add({ env: "production", kind: "secret" });
		const variable = await add({ env: "production", value: "https://xhire.net" });
		await add({ env: "staging" });
		const userId = newUserId();
		const from = origin();
		const entries = await vault.entries({ env: "production", key, userId, origin: from });
		const mine = entries.filter((entry) => [secret.id, variable.id].includes(entry.id));
		expect(mine).toEqual(
			[secret, variable].sort((first, second) => first.name.localeCompare(second.name)),
		);
		expect(entries.every((entry) => entry.env === "production")).toBe(true);
		expect(mine.find((entry) => entry.id === secret.id)?.value).toBeNull();
		expect(mine.find((entry) => entry.id === variable.id)?.value).toBe("https://xhire.net");
		expect(await logOf(from)).toMatchObject([
			{ action: "view", userId, env: "production", name: null },
		]);
	});
});

describe("Vault.update", () => {
	it("replaces a variable's value, as the admin, and logs it", async () => {
		const entry = await add();
		const userId = newUserId();
		const from = origin();
		const updated = await vault.update({
			change: { env: "local", name: entry.name, value: "http://localhost:4000" },
			key,
			userId,
			origin: from,
		});
		expect(updated).toMatchObject({
			value: "http://localhost:4000",
			note: null,
			kind: "variable",
			createdBy: entry.createdBy,
			updatedBy: userId,
		});
		expect(await logOf(from)).toMatchObject([{ action: "update", userId, name: entry.name }]);
	});

	it("replaces a secret's value without showing it", async () => {
		const entry = await add({ kind: "secret", value: "old" });
		const updated = await vault.update({
			change: { env: "local", name: entry.name, value: "new" },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(updated).toMatchObject({ kind: "secret", value: null });
	});

	it("sets and clears the note, keeping the value", async () => {
		const entry = await add();
		const noted = await vault.update({
			change: { env: "local", name: entry.name, note: "  From Clerk's dashboard  " },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(noted).toMatchObject({ note: "From Clerk's dashboard", value: entry.value });
		const cleared = await vault.update({
			change: { env: "local", name: entry.name, note: null },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(cleared).toMatchObject({ note: null, value: entry.value });
	});

	it("gives null, and logs nothing, when there is no such entry", async () => {
		const from = origin();
		const updated = await vault.update({
			change: { env: "local", name: newName(), value: "v" },
			key,
			userId: newUserId(),
			origin: from,
		});
		expect(updated).toBeNull();
		expect(await logOf(from)).toEqual([]);
	});

	it("refuses a change that changes nothing", async () => {
		const entry = await add();
		await expect(
			vault.update({
				change: { env: "local", name: entry.name },
				key,
				userId: newUserId(),
				origin: origin(),
			}),
		).rejects.toThrow("A change sets a value, a note, or both");
	});
});

describe("Vault.generate", () => {
	it("makes a new secret, shows its value this once, and logs it", async () => {
		const userId = newUserId();
		const from = origin();
		const name = newName();
		const { entry, value } = await vault.generate({
			slot: { env: "staging", name },
			key,
			userId,
			origin: from,
		});
		expect(value).toMatch(/^[0-9a-f]{64}$/);
		expect(entry).toMatchObject({ env: "staging", name, kind: "secret", value: null, note: null });
		expect(await logOf(from)).toMatchObject([{ action: "generate", userId, env: "staging", name }]);
		const { secret } = await token("staging");
		const pulled = await vault.pull({ token: secret, key, origin: origin() });
		expect(pulled?.values[name]).toBe(value);
	});

	it("replaces an existing entry's value, keeping its kind and note", async () => {
		const entry = await vault.create({
			entry: { env: "local", name: newName(), kind: "variable", value: "old", note: "Kept" },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		if (entry === null) throw new Error("the entry should have been added");
		const userId = newUserId();
		const { entry: replaced, value } = await vault.generate({
			slot: { env: "local", name: entry.name },
			key,
			userId,
			origin: origin(),
		});
		expect(replaced).toMatchObject({
			id: entry.id,
			kind: "variable",
			value,
			note: "Kept",
			createdBy: entry.createdBy,
			updatedBy: userId,
		});
	});
});

describe("Vault.remove", () => {
	it("removes the entry, as the admin, and logs it", async () => {
		const entry = await add();
		const userId = newUserId();
		const from = origin();
		const slot: VaultSlot = { env: "local", name: entry.name };
		expect(await vault.remove({ slot, userId, origin: from })).toBe(true);
		expect(await logOf(from)).toMatchObject([{ action: "delete", userId, name: entry.name }]);
		const left = await db
			.selectFrom("vaultEntries")
			.select("id")
			.where("id", "=", entry.id)
			.executeTakeFirst();
		expect(left).toBeUndefined();
	});

	it("gives false, and logs nothing, when there is no such entry", async () => {
		const from = origin();
		const slot: VaultSlot = { env: "local", name: newName() };
		expect(await vault.remove({ slot, userId: newUserId(), origin: from })).toBe(false);
		expect(await logOf(from)).toEqual([]);
	});
});

describe("Vault.createToken", () => {
	it("makes a token, shows it this once, keeps only its hash, and logs it", async () => {
		const userId = newUserId();
		const from = origin();
		const { token: made, secret } = await vault.createToken({
			token: { name: "  CI  ", env: "staging" },
			userId,
			origin: from,
		});
		expect(secret).toMatch(/^xv_[A-Za-z0-9_-]{43}$/);
		expect(made).toMatchObject({
			name: "CI",
			env: "staging",
			hint: secret.slice(0, 11),
			createdBy: userId,
			lastUsedAt: null,
			revokedBy: null,
			revokedAt: null,
		});
		expect(made).not.toHaveProperty("hash");
		const row = await db
			.selectFrom("vaultTokens")
			.select("hash")
			.where("id", "=", made.id)
			.executeTakeFirstOrThrow();
		expect(row.hash).not.toContain(secret.slice(3));
		expect(await logOf(from)).toMatchObject([
			{ action: "create-token", userId, tokenId: made.id, env: "staging", name: null },
		]);
	});
});

describe("Vault.tokens", () => {
	it("lists every token, the newest first, without hashes", async () => {
		const { token: first } = await token("local");
		const { token: second } = await token("production");
		const tokens = await vault.tokens();
		const mine = tokens.filter((each) => [first.id, second.id].includes(each.id));
		expect(mine).toEqual([second, first]);
	});
});

describe("Vault.revokeToken", () => {
	it("revokes the token, as the admin, once, and logs it once", async () => {
		const { token: made } = await token("local");
		const userId = newUserId();
		const from = origin();
		const revoked = await vault.revokeToken({ id: made.id, userId, origin: from });
		expect(revoked).toMatchObject({
			id: made.id,
			revokedBy: userId,
			revokedAt: expect.any(Number),
		});
		const again = await vault.revokeToken({ id: made.id, userId: newUserId(), origin: from });
		expect(again).toEqual(revoked);
		expect(await logOf(from)).toMatchObject([
			{ action: "revoke-token", userId, tokenId: made.id, env: "local" },
		]);
	});

	it("gives null when there is no such token", async () => {
		const revoked = await vault.revokeToken({
			id: crypto.randomUUID(),
			userId: newUserId(),
			origin: origin(),
		});
		expect(revoked).toBeNull();
	});
});

describe("Vault.pull", () => {
	it("gives every value in the token's environment, secrets too, and logs each", async () => {
		const secret = await add({ env: "staging", kind: "secret", value: "sk-ant-staging" });
		const variable = await add({ env: "staging", value: "https://staging.xhire.net" });
		const elsewhere = await add({ env: "local" });
		const { token: made, secret: pulling } = await token("staging");
		const from = origin();
		const pulled = await vault.pull({ token: pulling, key, origin: from });
		if (pulled === null) throw new Error("the token should have pulled");
		expect(pulled.env).toBe("staging");
		expect(pulled.values).toMatchObject({
			[secret.name]: "sk-ant-staging",
			[variable.name]: "https://staging.xhire.net",
		});
		expect(pulled.values).not.toHaveProperty(elsewhere.name);
		const log = await logOf(from);
		expect(log.every((row) => row.action === "pull" && row.tokenId === made.id)).toBe(true);
		expect(log.every((row) => row.userId === null && row.env === "staging")).toBe(true);
		expect(log.map((row) => row.name)).toEqual(
			expect.arrayContaining([secret.name, variable.name]),
		);
		expect(log).toHaveLength(Object.keys(pulled.values).length);
		const [used] = (await vault.tokens()).filter((each) => each.id === made.id);
		expect(used?.lastUsedAt).toEqual(expect.any(Number));
	});

	it("logs a pull that found nothing once, with no name", async () => {
		// Production emptied: the tests before this one are done with it, and none after use it.
		const { secret } = await vault.createToken({
			token: { name: "Empty", env: "production" },
			userId: newUserId(),
			origin: origin(),
		});
		await db.deleteFrom("vaultEntries").where("env", "=", "production").execute();
		const from = origin();
		expect(await vault.pull({ token: secret, key, origin: from })).toEqual({
			env: "production",
			values: {},
		});
		expect(await logOf(from)).toMatchObject([{ action: "pull", name: null, env: "production" }]);
	});

	it("refuses an unknown token, and logs the denial", async () => {
		const from = origin();
		expect(await vault.pull({ token: "xv_nope", key, origin: from })).toBeNull();
		expect(await logOf(from)).toMatchObject([
			{ action: "deny", userId: null, tokenId: null, env: null, name: null, ip: "197.34.1.20" },
		]);
	});

	it("refuses a revoked token, and logs the denial under it", async () => {
		const { token: made, secret } = await token("local");
		await vault.revokeToken({ id: made.id, userId: newUserId(), origin: origin() });
		const from = origin();
		expect(await vault.pull({ token: secret, key, origin: from })).toBeNull();
		expect(await logOf(from)).toMatchObject([
			{ action: "deny", tokenId: made.id, env: "local", userId: null },
		]);
	});
});

describe("the log's rotation", () => {
	/** A day, in milliseconds. */
	const DAY_MS = 24 * 60 * 60 * 1000;

	/** A refused pull logged `days` ago, as if it were. */
	async function deniedDaysAgo(days: number): Promise<VaultOrigin> {
		const from = origin();
		await db
			.insertInto("vaultAccess")
			.values({
				id: crypto.randomUUID(),
				action: "deny",
				...from,
				createdAt: Date.now() - days * DAY_MS,
			})
			.execute();
		return from;
	}

	it("deletes what is older than the retention as it logs, and keeps the rest", async () => {
		const expired = await deniedDaysAgo(LOG_RETENTION_DAYS + 1);
		const kept = await deniedDaysAgo(LOG_RETENTION_DAYS - 1);
		await vault.pull({ token: "xv_nope", key, origin: origin() });
		expect(await logOf(expired)).toEqual([]);
		expect(await logOf(kept)).toHaveLength(1);
	});

	it("rotates with a change too, in the change's batch", async () => {
		const expired = await deniedDaysAgo(LOG_RETENTION_DAYS + 1);
		await add();
		expect(await logOf(expired)).toEqual([]);
	});
});

describe("Vault.access", () => {
	it("pages the log, the newest first, and says when there is more", async () => {
		const rays: (string | null)[] = [];
		// One after another, so the log's order is theirs.
		for (const from of Array.from({ length: ACCESS_PAGE_SIZE + 1 }, origin)) {
			await vault.pull({ token: "xv_nope", key, origin: from });
			rays.push(from.ray);
		}
		const filter: VaultFilter = { env: null, action: "deny" };
		const first = await vault.access({ filter, page: 1 });
		expect(first.accesses).toHaveLength(ACCESS_PAGE_SIZE);
		expect(first.more).toBe(true);
		expect(first.accesses.at(0)?.ray).toBe(rays.at(-1));
		const second = await vault.access({ filter, page: 2 });
		expect(second.accesses.map((access) => access.ray)).toContain(rays.at(0));
		const times = [...first.accesses, ...second.accesses].map((access) => access.createdAt);
		expect(times).toEqual([...times].sort((a, b) => b - a));
	});

	it("filters by environment and action", async () => {
		const entry = await add({ env: "staging" });
		const local = await vault.access({ filter: { env: "local", action: null }, page: 1 });
		expect(local.accesses.every((access) => access.env === "local")).toBe(true);
		const created = await vault.access({ filter: { env: "staging", action: "create" }, page: 1 });
		expect(created.accesses.at(0)).toMatchObject({
			action: "create",
			env: "staging",
			name: entry.name,
		});
		const all = await vault.access({ filter: { env: null, action: null }, page: 1 });
		expect(all.accesses.length).toBeGreaterThan(0);
	});

	it("refuses a page before the first", async () => {
		await expect(vault.access({ filter: { env: null, action: null }, page: 0 })).rejects.toThrow();
	});
});
