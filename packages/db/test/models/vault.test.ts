import { newUserId } from "@test/fixtures";
import { newVaultEntryId, newVaultTokenId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { unseal, vaultKey } from "@/cipher";
import { db } from "@/db";
import { ACCESS_PAGE_SIZE, LOG_RETENTION_DAYS, Vault } from "@/models/vault";
import type {
	NewVaultEntry,
	VaultEntry,
	VaultEnv,
	VaultFilter,
	VaultOrigin,
} from "@/schemas/vault";

const vault = new Vault();

/** What a pull asks for when the test is about something else (a refusal, the log). */
const NAMES = ["APP_URL"];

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

/** Declares a workspace no other test uses, "ws-3f9a…", and gives its name. */
async function workspace(): Promise<string> {
	const name = `ws-${crypto.randomUUID().slice(0, 8)}`;
	const made = await vault.createWorkspace({ name, userId: newUserId(), origin: origin() });
	if (made === null) throw new Error("the workspace should have been declared");
	return made.name;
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

/** Adds an entry, under a fresh name unless given one, as a fresh admin. */
async function add({
	env = "local",
	name = newName(),
	workspaces = [],
	kind = "variable",
	value = "http://localhost:3000",
}: {
	env?: VaultEnv;
	name?: string;
	workspaces?: string[];
	kind?: NewVaultEntry["kind"];
	value?: string;
} = {}): Promise<VaultEntry> {
	const entry = await vault.create({
		entry: { env, name, workspaces, kind, value, note: null },
		key,
		userId: newUserId(),
		origin: origin(),
	});
	if (entry === "taken") throw new Error("the entry should have been added");
	return entry;
}

/** Makes a token for the environments, as a fresh admin. */
function token(...envs: VaultEnv[]) {
	return vault.createToken({
		token: { name: "Ahmed's laptop", envs },
		userId: newUserId(),
		origin: origin(),
	});
}

/** Pulls the names for the workspace with a fresh token for the environment, naming it. */
async function pull({
	env,
	workspace,
	names,
}: {
	env: VaultEnv;
	workspace: string | null;
	names: string[];
}) {
	const { secret } = await token(env);
	return vault.pull({ token: secret, env, workspace, names, key, origin: origin() });
}

/** The entry's value, revealed as a fresh admin; throws when there is no such entry. */
async function revealed(id: VaultEntry["id"]): Promise<string> {
	const value = await vault.reveal({ id, key, userId: newUserId(), origin: origin() });
	if (value === null) throw new Error("the entry should be there");
	return value;
}

/** The values a pull gave; throws when it was refused. */
function valuesOf(pulled: Awaited<ReturnType<typeof vault.pull>>) {
	if (pulled === null || pulled === "ambiguous") throw new Error("the pull should have worked");
	return pulled.values;
}

describe("Vault.create", () => {
	it("adds a variable for every workspace, shows its value, and logs it as the admin's", async () => {
		const userId = newUserId();
		const from = origin();
		const name = newName();
		const entry = await vault.create({
			entry: {
				env: "staging",
				name,
				workspaces: [],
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
			workspaces: [],
			kind: "variable",
			value: "https://staging.xhire.net",
			hint: null,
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
				workspace: null,
				ip: "197.34.1.20",
				country: "EG",
				userAgent: "curl/8.7.1",
			},
		]);
	});

	it("adds an entry for some workspaces, which it lists by name", async () => {
		const [web, engine] = [await workspace(), await workspace()];
		const entry = await add({ workspaces: [web, engine] });
		expect(entry.workspaces).toEqual([web, engine].sort());
	});

	it("shows a long secret only by its last 4 characters", async () => {
		const entry = await add({ kind: "secret", value: "sk-ant-api03-abcdefgh-a1b2" });
		expect(entry).toMatchObject({ value: null, hint: "a1b2" });
	});

	it("adds a secret without ever showing it, and keeps it encrypted", async () => {
		const entry = await add({ kind: "secret", value: "sk-ant-plain" });
		// 12 characters: too short to give any of it away.
		expect(entry).toMatchObject({ value: null, hint: null });
		const row = await db
			.selectFrom("vaultEntries")
			.select("sealed")
			.where("id", "=", entry.id)
			.executeTakeFirstOrThrow();
		expect(row.sealed).not.toContain("sk-ant-plain");
	});

	it("keeps an empty value", async () => {
		expect(await add({ value: "" })).toMatchObject({ value: "", hint: null });
	});

	it("gives the same name different values for workspaces that do not overlap", async () => {
		const [web, agents] = [await workspace(), await workspace()];
		const name = newName();
		await add({ name });
		await add({ name, workspaces: [web] });
		await add({ name, workspaces: [agents] });
		const rows = await db
			.selectFrom("vaultEntries")
			.select("id")
			.where("name", "=", name)
			.execute();
		expect(rows).toHaveLength(3);
	});

	it.each([
		["for every workspace twice", [], []],
		["for a workspace twice", ["a"], ["a"]],
		["for overlapping workspaces", ["a"], ["a", "b"]],
	])("adds nothing, and logs nothing, %s", async (_, first, second) => {
		const [a, b] = [await workspace(), await workspace()];
		const named = (list: string[]) => list.map((each) => (each === "a" ? a : b));
		const name = newName();
		await add({ name, workspaces: named(first) });
		const from = origin();
		const again = await vault.create({
			entry: {
				env: "local",
				name,
				workspaces: named(second),
				kind: "secret",
				value: "x",
				note: null,
			},
			key,
			userId: newUserId(),
			origin: from,
		});
		expect(again).toBe("taken");
		expect(await logOf(from)).toEqual([]);
	});

	it("takes the same name in another environment", async () => {
		const entry = await add({ env: "local" });
		const other = await add({ env: "production", name: entry.name, value: "https://xhire.net" });
		expect(other).toMatchObject({
			env: "production",
			name: entry.name,
			value: "https://xhire.net",
		});
	});

	it.each([
		["a lower case name", { name: "app_url" }],
		["a value with a line break", { value: "one\ntwo" }],
		["a workspace twice", { workspaces: ["web", "web"] }],
		["a workspace not in kebab-case", { workspaces: ["Web"] }],
	])("refuses %s", async (_, wrong) => {
		const entry: NewVaultEntry = {
			env: "local",
			name: newName(),
			workspaces: [],
			kind: "variable",
			value: "v",
			note: null,
			...wrong,
		};
		await expect(
			vault.create({ entry, key, userId: newUserId(), origin: origin() }),
		).rejects.toThrow();
	});

	it("refuses a workspace no one declared", async () => {
		await expect(add({ workspaces: ["never-declared"] })).rejects.toThrow();
	});
});

describe("Vault.entries", () => {
	it("lists the environment's entries by name, for every workspace first, and logs the view", async () => {
		const web = await workspace();
		const name = newName();
		const scoped = await add({ env: "production", name, workspaces: [web], kind: "secret" });
		const everyone = await add({ env: "production", name, value: "https://xhire.net" });
		await add({ env: "staging" });
		const userId = newUserId();
		const from = origin();
		const entries = await vault.entries({ env: "production", key, userId, origin: from });
		expect(entries.every((entry) => entry.env === "production")).toBe(true);
		expect(entries.filter((entry) => entry.name === name)).toEqual([everyone, scoped]);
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
			change: { id: entry.id, value: "http://localhost:4000" },
			key,
			userId,
			origin: from,
		});
		expect(updated).toMatchObject({
			value: "http://localhost:4000",
			kind: "variable",
			createdBy: entry.createdBy,
			updatedBy: userId,
		});
		expect(await logOf(from)).toMatchObject([{ action: "update", userId, name: entry.name }]);
	});

	it("replaces a secret's value without showing it", async () => {
		const entry = await add({ kind: "secret", value: "old" });
		const updated = await vault.update({
			change: { id: entry.id, value: "new" },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(updated).toMatchObject({ kind: "secret", value: null });
	});

	it("empties a value", async () => {
		const entry = await add();
		const updated = await vault.update({
			change: { id: entry.id, value: "" },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(updated).toMatchObject({ value: "" });
	});

	it("sets and clears the note, keeping the value", async () => {
		const entry = await add();
		const noted = await vault.update({
			change: { id: entry.id, note: "  From Clerk's dashboard  " },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(noted).toMatchObject({ note: "From Clerk's dashboard", value: entry.value });
		const cleared = await vault.update({
			change: { id: entry.id, note: null },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(cleared).toMatchObject({ note: null, value: entry.value });
	});

	it("moves an entry to other workspaces, and back to every one", async () => {
		const [web, agents] = [await workspace(), await workspace()];
		const entry = await add({ workspaces: [web] });
		const moved = await vault.update({
			change: { id: entry.id, workspaces: [agents] },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(moved).toMatchObject({ workspaces: [agents], value: entry.value });
		const everyone = await vault.update({
			change: { id: entry.id, workspaces: [] },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(everyone).toMatchObject({ workspaces: [] });
	});

	it("keeps an entry's workspaces when a change does not name them", async () => {
		const web = await workspace();
		const entry = await add({ workspaces: [web] });
		const updated = await vault.update({
			change: { id: entry.id, value: "x" },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(updated).toMatchObject({ workspaces: [web] });
	});

	it("refuses, and logs nothing for, workspaces another entry of the name is for", async () => {
		const [web, agents] = [await workspace(), await workspace()];
		const name = newName();
		await add({ name, workspaces: [web] });
		const entry = await add({ name, workspaces: [agents] });
		const from = origin();
		const moved = await vault.update({
			change: { id: entry.id, workspaces: [agents, web] },
			key,
			userId: newUserId(),
			origin: from,
		});
		expect(moved).toBe("taken");
		expect(await logOf(from)).toEqual([]);
	});

	it("gives missing, and logs nothing, when there is no such entry", async () => {
		const from = origin();
		const updated = await vault.update({
			change: { id: crypto.randomUUID(), value: "v" },
			key,
			userId: newUserId(),
			origin: from,
		});
		expect(updated).toBe("missing");
		expect(await logOf(from)).toEqual([]);
	});

	it("refuses a change that changes nothing", async () => {
		const entry = await add();
		await expect(
			vault.update({ change: { id: entry.id }, key, userId: newUserId(), origin: origin() }),
		).rejects.toThrow("A change sets a name, a value, a note, workspaces, or some of them");
	});

	it("renames a secret, keeping its value, sealed under its new name", async () => {
		const entry = await add({
			env: "production",
			kind: "secret",
			value: "dop_v1_abcdef0123456789",
		});
		const renamed = newName();
		const userId = newUserId();
		const from = origin();
		const updated = await vault.update({
			change: { id: entry.id, name: renamed },
			key,
			userId,
			origin: from,
		});
		expect(updated).toMatchObject({ name: renamed, kind: "secret", value: null, hint: "6789" });
		expect(await revealed(entry.id)).toBe("dop_v1_abcdef0123456789");
		const sealed = await db
			.selectFrom("vaultEntries")
			.select("sealed")
			.where("id", "=", entry.id)
			.executeTakeFirstOrThrow();
		await expect(
			unseal({ key, slot: { env: "production", name: entry.name }, sealed: sealed.sealed }),
		).rejects.toThrow();
		expect(await logOf(from)).toMatchObject([{ action: "update", userId, name: renamed }]);
	});

	it("renames and gives a new value at once, sealing the new value under the new name", async () => {
		const entry = await add({ kind: "secret", value: "old-secret-value-1234" });
		const renamed = newName();
		await vault.update({
			change: { id: entry.id, name: renamed, value: "new-secret-value-5678" },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(await revealed(entry.id)).toBe("new-secret-value-5678");
	});

	it("writes the new name over the entry's past log rows in its environment only", async () => {
		const name = newName();
		const entry = await add({ env: "production", name });
		const other = await add({ env: "staging", name });
		await vault.reveal({ id: entry.id, key, userId: newUserId(), origin: origin() });
		const renamed = newName();
		await vault.update({
			change: { id: entry.id, name: renamed },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		const rows = await db
			.selectFrom("vaultAccess")
			.select(["env", "name", "action"])
			.where("name", "in", [name, renamed])
			.execute();
		expect(rows.filter((row) => row.env === "production")).toEqual(
			expect.arrayContaining([
				{ env: "production", name: renamed, action: "create" },
				{ env: "production", name: renamed, action: "reveal" },
				{ env: "production", name: renamed, action: "update" },
			]),
		);
		expect(rows.filter((row) => row.env === "production" && row.name === name)).toEqual([]);
		expect(rows.filter((row) => row.env === "staging")).toEqual([
			{ env: "staging", name: other.name, action: "create" },
		]);
	});

	it("keeps the sealed value and the log as they are when the name given is the one it has", async () => {
		const entry = await add({ kind: "secret", value: "kept-secret-value-1234" });
		const before = await db
			.selectFrom("vaultEntries")
			.select("sealed")
			.where("id", "=", entry.id)
			.executeTakeFirstOrThrow();
		const from = origin();
		await vault.update({
			change: { id: entry.id, name: entry.name, note: "Same name" },
			key,
			userId: newUserId(),
			origin: from,
		});
		const after = await db
			.selectFrom("vaultEntries")
			.select("sealed")
			.where("id", "=", entry.id)
			.executeTakeFirstOrThrow();
		expect(after.sealed).toBe(before.sealed);
		expect(await logOf(from)).toMatchObject([{ action: "update", name: entry.name }]);
	});

	it("refuses, and logs nothing for, a name another entry for every workspace has", async () => {
		const taken = await add();
		const entry = await add();
		const from = origin();
		const updated = await vault.update({
			change: { id: entry.id, name: taken.name },
			key,
			userId: newUserId(),
			origin: from,
		});
		expect(updated).toBe("taken");
		expect(await logOf(from)).toEqual([]);
	});

	it("refuses a name another entry has for one of the entry's own workspaces", async () => {
		const web = await workspace();
		const taken = await add({ workspaces: [web] });
		const entry = await add({ workspaces: [web] });
		const updated = await vault.update({
			change: { id: entry.id, name: taken.name },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(updated).toBe("taken");
	});

	it("takes a name another entry has for other workspaces", async () => {
		const [web, agents] = [await workspace(), await workspace()];
		const taken = await add({ workspaces: [web] });
		const entry = await add({ workspaces: [agents] });
		const updated = await vault.update({
			change: { id: entry.id, name: taken.name },
			key,
			userId: newUserId(),
			origin: origin(),
		});
		expect(updated).toMatchObject({ name: taken.name, workspaces: [agents] });
	});

	it("refuses a name an env file could not hold", async () => {
		const entry = await add();
		await expect(
			vault.update({
				change: { id: entry.id, name: "app-url" },
				key,
				userId: newUserId(),
				origin: origin(),
			}),
		).rejects.toThrow();
	});
});

describe("Vault.reveal", () => {
	it("gives a secret's value, as the admin, and logs it before", async () => {
		const entry = await add({
			env: "production",
			kind: "secret",
			value: "dop_v1_abcdef0123456789",
		});
		const userId = newUserId();
		const from = origin();
		const value = await vault.reveal({ id: entry.id, key, userId, origin: from });
		expect(value).toBe("dop_v1_abcdef0123456789");
		expect(await logOf(from)).toMatchObject([
			{ action: "reveal", userId, tokenId: null, env: "production", name: entry.name },
		]);
	});

	it("gives a variable's value too", async () => {
		const entry = await add({ value: "temporal" });
		expect(await revealed(entry.id)).toBe("temporal");
	});

	it("gives null, and logs nothing, when there is no such entry", async () => {
		const from = origin();
		const value = await vault.reveal({
			id: newVaultEntryId(),
			key,
			userId: newUserId(),
			origin: from,
		});
		expect(value).toBeNull();
		expect(await logOf(from)).toEqual([]);
	});
});

describe("Vault.remove", () => {
	it("removes the entry and its workspaces, as the admin, and logs it", async () => {
		const web = await workspace();
		const entry = await add({ workspaces: [web] });
		const userId = newUserId();
		const from = origin();
		expect(await vault.remove({ id: entry.id, userId, origin: from })).toBe(true);
		expect(await logOf(from)).toMatchObject([{ action: "delete", userId, name: entry.name }]);
		const left = await db
			.selectFrom("vaultEntryWorkspaces")
			.select("entryId")
			.where("entryId", "=", entry.id)
			.executeTakeFirst();
		expect(left).toBeUndefined();
	});

	it("gives false, and logs nothing, when there is no such entry", async () => {
		const from = origin();
		expect(await vault.remove({ id: newVaultEntryId(), userId: newUserId(), origin: from })).toBe(
			false,
		);
		expect(await logOf(from)).toEqual([]);
	});
});

describe("Vault.locate", () => {
	it("finds the entry for exactly the workspaces, else says whether one can be added", async () => {
		const [agents, web] = [await workspace(), await workspace()];
		const name = newName();
		const entry = await add({ name, workspaces: [agents] });
		const locate = (workspaces: string[]) => vault.locate({ env: "local", name, workspaces });
		expect(await locate([agents])).toEqual({ id: entry.id });
		expect(await locate([web])).toBe("free");
		expect(await locate([])).toBe("free");
		expect(await locate([web, agents])).toBe("taken");
	});
});

describe("Vault workspaces", () => {
	it("declares a workspace, lists it, and logs it", async () => {
		const userId = newUserId();
		const from = origin();
		const name = `ws-${crypto.randomUUID().slice(0, 8)}`;
		const made = await vault.createWorkspace({ name, userId, origin: from });
		expect(made).toMatchObject({ name, createdBy: userId });
		expect((await vault.workspaces()).map((each) => each.name)).toContain(name);
		expect(await logOf(from)).toMatchObject([
			{ action: "create-workspace", userId, workspace: name, env: null },
		]);
	});

	it("gives null, and logs nothing, for a workspace already declared", async () => {
		const name = await workspace();
		const from = origin();
		expect(await vault.createWorkspace({ name, userId: newUserId(), origin: from })).toBeNull();
		expect(await logOf(from)).toEqual([]);
	});

	it("keeps a workspace an entry is for", async () => {
		const name = await workspace();
		await add({ workspaces: [name] });
		const from = origin();
		expect(await vault.removeWorkspace({ name, userId: newUserId(), origin: from })).toBe("in-use");
		expect(await logOf(from)).toEqual([]);
	});

	it("removes a workspace no entry is for, and logs it", async () => {
		const name = await workspace();
		const userId = newUserId();
		const from = origin();
		expect(await vault.removeWorkspace({ name, userId, origin: from })).toBe("removed");
		expect((await vault.workspaces()).map((each) => each.name)).not.toContain(name);
		expect(await logOf(from)).toMatchObject([
			{ action: "delete-workspace", userId, workspace: name },
		]);
	});

	it("gives missing for a workspace no one declared", async () => {
		const removed = await vault.removeWorkspace({
			name: "never-declared",
			userId: newUserId(),
			origin: origin(),
		});
		expect(removed).toBe("missing");
	});
});

describe("Vault.createToken", () => {
	it("makes a token, shows it this once, keeps only its hash, and logs it", async () => {
		const userId = newUserId();
		const from = origin();
		const { token: made, secret } = await vault.createToken({
			token: { name: "  CI  ", envs: ["staging"] },
			userId,
			origin: from,
		});
		expect(secret).toMatch(/^xv_[A-Za-z0-9_-]{43}$/);
		expect(made).toMatchObject({
			name: "CI",
			envs: ["staging"],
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

	it("makes a token for several environments, in their order, and logs it in each", async () => {
		const from = origin();
		const { token: made } = await vault.createToken({
			token: { name: "Ahmed's laptop", envs: ["local", "production"] },
			userId: newUserId(),
			origin: from,
		});
		expect(made.envs).toEqual(["production", "local"]);
		const log = await logOf(from);
		expect(log.map((row) => row.env).sort()).toEqual(["local", "production"]);
		expect(log.every((row) => row.action === "create-token" && row.tokenId === made.id)).toBe(true);
	});

	it.each<[string, VaultEnv[]]>([
		["no environment", []],
		["one environment twice", ["local", "local"]],
	])("refuses a token for %s", async (_, envs) => {
		await expect(
			vault.createToken({ token: { name: "CI", envs }, userId: newUserId(), origin: origin() }),
		).rejects.toThrow();
	});
});

describe("Vault.tokens", () => {
	it("lists every token, the newest first, with its environments, without hashes", async () => {
		const { token: first } = await token("local");
		const { token: second } = await token("production", "staging");
		const tokens = await vault.tokens();
		const mine = tokens.filter((each) => [first.id, second.id].includes(each.id));
		expect(mine).toEqual([second, first]);
		expect(mine.map((each) => each.envs)).toEqual([["production", "staging"], ["local"]]);
	});
});

describe("Vault.revokeToken", () => {
	it("revokes a token for several environments, and logs it once in each", async () => {
		const { token: made } = await token("local", "production");
		const from = origin();
		await vault.revokeToken({ id: made.id, userId: newUserId(), origin: from });
		const log = await logOf(from);
		expect(log.map((row) => [row.action, row.env]).sort()).toEqual([
			["revoke-token", "local"],
			["revoke-token", "production"],
		]);
	});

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
			id: newVaultTokenId(),
			userId: newUserId(),
			origin: origin(),
		});
		expect(revoked).toBeNull();
	});
});

describe("Vault.pull", () => {
	it("gives the named values in the token's environment, secrets too, and logs each", async () => {
		const secret = await add({ env: "staging", kind: "secret", value: "sk-ant-staging" });
		const variable = await add({ env: "staging", value: "https://staging.xhire.net" });
		const elsewhere = await add({ env: "local" });
		const { token: made, secret: pulling } = await token("staging");
		const from = origin();
		const names = [secret.name, variable.name, elsewhere.name];
		const pulled = await vault.pull({
			token: pulling,
			env: "staging",
			workspace: null,
			names,
			key,
			origin: from,
		});
		expect(pulled).toEqual({
			env: "staging",
			workspace: null,
			values: { [secret.name]: "sk-ant-staging", [variable.name]: "https://staging.xhire.net" },
			kinds: { [secret.name]: "secret", [variable.name]: "variable" },
		});
		const log = await logOf(from);
		expect(log.every((row) => row.action === "pull" && row.tokenId === made.id)).toBe(true);
		expect(log.every((row) => row.userId === null && row.env === "staging")).toBe(true);
		expect(log.map((row) => row.name).sort()).toEqual([secret.name, variable.name].sort());
		const [used] = (await vault.tokens()).filter((each) => each.id === made.id);
		expect(used?.lastUsedAt).toEqual(expect.any(Number));
	});

	it("gives a workspace its own value, else the one for every workspace", async () => {
		const [agents, web, engine] = [await workspace(), await workspace(), await workspace()];
		const name = newName();
		await add({ env: "staging", name, value: "ws://localhost:7880" });
		await add({ env: "staging", name, workspaces: [agents, engine], value: "ws://livekit:7880" });
		const forAgents = await pull({ env: "staging", workspace: agents, names: [name] });
		expect(valuesOf(forAgents)).toEqual({ [name]: "ws://livekit:7880" });
		const forEngine = await pull({ env: "staging", workspace: engine, names: [name] });
		expect(valuesOf(forEngine)).toEqual({ [name]: "ws://livekit:7880" });
		const forWeb = await pull({ env: "staging", workspace: web, names: [name] });
		expect(valuesOf(forWeb)).toEqual({ [name]: "ws://localhost:7880" });
		const forNone = await pull({ env: "staging", workspace: null, names: [name] });
		expect(valuesOf(forNone)).toEqual({ [name]: "ws://localhost:7880" });
	});

	it("gives other workspaces nothing for a name only some workspaces have", async () => {
		const [web, engine] = [await workspace(), await workspace()];
		const name = newName();
		await add({ env: "staging", name, workspaces: [web] });
		expect(valuesOf(await pull({ env: "staging", workspace: engine, names: [name] }))).toEqual({});
		expect(valuesOf(await pull({ env: "staging", workspace: null, names: [name] }))).toEqual({});
	});

	it("logs the workspace a pull asked for", async () => {
		const web = await workspace();
		const entry = await add({ env: "staging" });
		const { secret } = await token("staging");
		const from = origin();
		await vault.pull({
			token: secret,
			env: "staging",
			workspace: web,
			names: [entry.name],
			key,
			origin: from,
		});
		expect(await logOf(from)).toMatchObject([{ action: "pull", name: entry.name, workspace: web }]);
	});

	it("gives, and logs, nothing that was not asked for", async () => {
		const asked = await add({ env: "staging" });
		const other = await add({ env: "staging" });
		const { secret } = await token("staging");
		const from = origin();
		const pulled = await vault.pull({
			token: secret,
			env: "staging",
			workspace: null,
			names: [asked.name],
			key,
			origin: from,
		});
		expect(valuesOf(pulled)).not.toHaveProperty(other.name);
		expect((await logOf(from)).map((row) => row.name)).toEqual([asked.name]);
	});

	it("logs a pull that found nothing once, with no name", async () => {
		const { secret } = await token("production");
		const from = origin();
		const pulled = await vault.pull({
			token: secret,
			env: "production",
			workspace: null,
			names: [newName()],
			key,
			origin: from,
		});
		expect(pulled).toEqual({ env: "production", workspace: null, values: {}, kinds: {} });
		expect(await logOf(from)).toMatchObject([{ action: "pull", name: null, env: "production" }]);
	});

	it("pulls each environment of a token for several, as asked", async () => {
		const name = newName();
		await add({ env: "local", name, value: "http://localhost:3000" });
		await add({ env: "production", name, value: "https://xhire.net" });
		const { secret } = await token("local", "production");
		const asking = { token: secret, workspace: null, names: [name], key };
		const local = await vault.pull({ ...asking, env: "local", origin: origin() });
		expect(local).toMatchObject({ env: "local", values: { [name]: "http://localhost:3000" } });
		const from = origin();
		const production = await vault.pull({ ...asking, env: "production", origin: from });
		expect(production).toMatchObject({
			env: "production",
			values: { [name]: "https://xhire.net" },
		});
		expect(await logOf(from)).toMatchObject([{ action: "pull", name, env: "production" }]);
	});

	it("pulls a token's only environment when the pull names none", async () => {
		const entry = await add({ env: "staging", value: "https://staging.xhire.net" });
		const { secret } = await token("staging");
		const pulled = await vault.pull({
			token: secret,
			env: null,
			workspace: null,
			names: [entry.name],
			key,
			origin: origin(),
		});
		expect(pulled).toMatchObject({ env: "staging", values: { [entry.name]: entry.value } });
	});

	it("gives ambiguous, and logs nothing, when a token for several names no environment", async () => {
		const { secret } = await token("local", "production");
		const from = origin();
		const pulled = await vault.pull({
			token: secret,
			env: null,
			workspace: null,
			names: NAMES,
			key,
			origin: from,
		});
		expect(pulled).toBe("ambiguous");
		expect(await logOf(from)).toEqual([]);
	});

	it("refuses an environment the token does not pull, and logs the denial in it", async () => {
		const { token: made, secret } = await token("local");
		const from = origin();
		const pulled = await vault.pull({
			token: secret,
			env: "production",
			workspace: null,
			names: NAMES,
			key,
			origin: from,
		});
		expect(pulled).toBeNull();
		expect(await logOf(from)).toMatchObject([
			{ action: "deny", tokenId: made.id, env: "production", name: null },
		]);
	});

	it.each([
		["no names", { names: [] }],
		["a name no env file could hold", { names: ["app-url"] }],
		["a workspace not in kebab-case", { names: NAMES, workspace: "Web" }],
	])("refuses a pull asking for %s", async (_, asked) => {
		const { secret } = await token("local");
		await expect(
			vault.pull({ token: secret, env: null, workspace: null, key, origin: origin(), ...asked }),
		).rejects.toThrow();
	});

	it("refuses an unknown token, and logs the denial", async () => {
		const from = origin();
		const pulled = await vault.pull({
			token: "xv_nope",
			env: null,
			workspace: null,
			names: NAMES,
			key,
			origin: from,
		});
		expect(pulled).toBeNull();
		expect(await logOf(from)).toMatchObject([
			{ action: "deny", userId: null, tokenId: null, env: null, name: null, ip: "197.34.1.20" },
		]);
	});

	it("refuses a revoked token, and logs the denial under it", async () => {
		const { token: made, secret } = await token("local");
		await vault.revokeToken({ id: made.id, userId: newUserId(), origin: origin() });
		const from = origin();
		const pulled = await vault.pull({
			token: secret,
			env: null,
			workspace: null,
			names: NAMES,
			key,
			origin: from,
		});
		expect(pulled).toBeNull();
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
		await vault.pull({
			token: "xv_nope",
			env: null,
			workspace: null,
			names: NAMES,
			key,
			origin: origin(),
		});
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
			await vault.pull({
				token: "xv_nope",
				env: null,
				workspace: null,
				names: NAMES,
				key,
				origin: from,
			});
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
