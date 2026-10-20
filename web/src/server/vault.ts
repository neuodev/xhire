"use server";

import { orNull, route, type UserId } from "@xhire/common";
import {
	models,
	VAULT_ENVS,
	VAULT_KINDS,
	type VaultEnv,
	type VaultKind,
	VaultNameSchema,
	type VaultOrigin,
} from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { requireAdmin } from "@/auth/admin";
import { type BulkSetting, MAX_BULK_SETTINGS, readBulk } from "@/components/vault/bulk";
import { ChangeFormSchema, EntryFormSchema, TokenFormSchema } from "@/components/vault/schema";
import { readVaultKey } from "@/vault/key";
import { originOf } from "@/vault/origin";

/**
 * Our admins' actions on the vault (/admin/vault). Every export of a "use server" file is a
 * public endpoint the browser can call, so each re-checks the admin and parses what it is sent;
 * the vault logs each one under them, with the request's origin. A secret's value never comes
 * back from here; only a new token does, once, to the admin who made it.
 */

const EnvSchema = z.enum(VAULT_ENVS);

/**
 * Adds an entry to the environment: true once saved, "taken" when the environment already has
 * one by its name.
 */
export async function addEntry({
	env,
	form,
}: {
	env: string;
	form: unknown;
}): Promise<true | "taken"> {
	const userId = await requireAdmin();
	const key = await requireKey();
	const { name, kind, value, note } = EntryFormSchema.parse(form);
	const entry = await models.vault.create({
		entry: { env: EnvSchema.parse(env), name, kind, value, note: orNull(note) },
		key,
		userId,
		origin: originOf(await headers()),
	});
	if (entry === null) return "taken";
	revalidatePath(route("adminVault"));
	return true;
}

/**
 * Changes an entry's note, and its value when a new one is given: true once saved, "missing"
 * when it was removed meanwhile.
 */
export async function changeEntry({
	env,
	name,
	form,
}: {
	env: string;
	name: string;
	form: unknown;
}): Promise<true | "missing"> {
	const userId = await requireAdmin();
	const key = await requireKey();
	const { value, note } = ChangeFormSchema.parse(form);
	const entry = await models.vault.update({
		change: {
			env: EnvSchema.parse(env),
			name: VaultNameSchema.parse(name),
			...newValue(value),
			note: orNull(note),
		},
		key,
		userId,
		origin: originOf(await headers()),
	});
	if (entry === null) return "missing";
	revalidatePath(route("adminVault"));
	return true;
}

/**
 * Imports a pasted env file's settings into the environment (components/vault/bulk.ts reads it):
 * a name the environment lacks is added as the kind given, one it has takes the new value and
 * keeps its kind. Each is logged as an add or a change. Nothing is saved while the paste has a
 * problem, sets nothing, or sets more than MAX_BULK_SETTINGS; the import's form shows those
 * first, so here they are an error.
 *   "A=1\nB=2", with B already there → { added: 1, replaced: 1 }
 */
export async function importEntries({
	env,
	kind,
	text,
}: {
	env: string;
	kind: string;
	text: string;
}): Promise<{ added: number; replaced: number }> {
	const userId = await requireAdmin();
	const key = await requireKey();
	const where = EnvSchema.parse(env);
	const as = z.enum(VAULT_KINDS).parse(kind);
	const { settings, problems } = readBulk(z.string().parse(text));
	if (problems.length > 0 || settings.length === 0 || settings.length > MAX_BULK_SETTINGS)
		throw new Error("The import has problems; its form shows them before sending");
	const origin = originOf(await headers());
	const outcomes = await Promise.all(
		settings.map((setting) => importOne({ env: where, kind: as, setting, key, userId, origin })),
	);
	revalidatePath(route("adminVault"));
	return {
		added: outcomes.filter((outcome) => outcome === "added").length,
		replaced: outcomes.filter((outcome) => outcome === "replaced").length,
	};
}

/** Adds the setting, or, when its name is taken, gives that entry its value. */
async function importOne({
	env,
	kind,
	setting,
	key,
	userId,
	origin,
}: {
	env: VaultEnv;
	kind: VaultKind;
	setting: BulkSetting;
	key: CryptoKey;
	userId: UserId;
	origin: VaultOrigin;
}): Promise<"added" | "replaced"> {
	const { name, value } = setting;
	const entry = { env, name, kind, value, note: null };
	const added = await models.vault.create({ entry, key, userId, origin });
	if (added !== null) return "added";
	await models.vault.update({ change: { env, name, value }, key, userId, origin });
	return "replaced";
}

/** Removes an entry; removing one already gone changes nothing. */
export async function removeEntry({ env, name }: { env: string; name: string }): Promise<null> {
	const userId = await requireAdmin();
	await models.vault.remove({
		slot: { env: EnvSchema.parse(env), name: VaultNameSchema.parse(name) },
		userId,
		origin: originOf(await headers()),
	});
	revalidatePath(route("adminVault"));
	return null;
}

/**
 * Makes a token that pulls the environment's entries, and returns it: the one time anyone sees
 * it, as the vault keeps only its hash.
 */
export async function createToken({ env, form }: { env: string; form: unknown }): Promise<string> {
	const userId = await requireAdmin();
	const { name } = TokenFormSchema.parse(form);
	const { secret } = await models.vault.createToken({
		token: { name, env: EnvSchema.parse(env) },
		userId,
		origin: originOf(await headers()),
	});
	revalidatePath(route("adminVault"));
	return secret;
}

/** Revokes a token: it pulls nothing from then on. */
export async function revokeToken({ id }: { id: string }): Promise<null> {
	const userId = await requireAdmin();
	await models.vault.revokeToken({ id, userId, origin: originOf(await headers()) });
	revalidatePath(route("adminVault"));
	return null;
}

/** The vault's key; the pages say when it is not set, so an action without one is an error. */
async function requireKey(): Promise<CryptoKey> {
	const key = await readVaultKey();
	if (key === null) throw new Error("VAULT_KEY is not set");
	return key;
}

/** The change's value: an empty field keeps the one the entry has. */
function newValue(value: string): { value?: string } {
	if (value === "") return {};
	return { value };
}
