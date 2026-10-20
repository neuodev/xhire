"use server";

import { orNull, route } from "@xhire/common";
import { models, VAULT_ENVS, VaultNameSchema } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { requireAdmin } from "@/auth/admin";
import { ChangeFormSchema, EntryFormSchema, TokenFormSchema } from "@/components/vault/schema";
import { readVaultKey } from "@/vault/key";
import { originOf } from "@/vault/origin";

/**
 * Our admins' actions on the vault (/admin/vault). Every export of a "use server" file is a
 * public endpoint the browser can call, so each re-checks the admin and parses what it is sent;
 * the vault logs each one under them, with the request's origin. A secret's value never comes
 * back from here, except a generated one, once, to the admin who generated it.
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
 * Gives an entry a fresh random value, and returns it: the one time anyone sees it. A new name
 * becomes a secret.
 */
export async function generateValue({ env, name }: { env: string; name: string }): Promise<string> {
	const userId = await requireAdmin();
	const key = await requireKey();
	const { value } = await models.vault.generate({
		slot: { env: EnvSchema.parse(env), name: VaultNameSchema.parse(name) },
		key,
		userId,
		origin: originOf(await headers()),
	});
	revalidatePath(route("adminVault"));
	return value;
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
