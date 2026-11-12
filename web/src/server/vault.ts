"use server";

import {
	orNull,
	route,
	type UserId,
	type VaultEntryId,
	VaultEntryIdSchema,
	VaultTokenIdSchema,
} from "@xhire/common";
import {
	models,
	VAULT_ENVS,
	VAULT_KINDS,
	VaultEntryWorkspacesSchema,
	type VaultEnv,
	type VaultKind,
	type VaultOrigin,
} from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { type BulkSetting, MAX_BULK_SETTINGS, readBulk } from "@/components/vault/bulk";
import {
	ChangeSchema,
	EntryFormSchema,
	VaultTokenFormSchema,
	WorkspaceFormSchema,
} from "@/components/vault/schema";
import { readVaultKey } from "@/vault/key";
import { originOf } from "@/vault/origin";

/**
 * Management's actions on the vault (/admin/vault). Every export of a "use server" file is a
 * public endpoint the browser can call, so each re-checks the caller is in management and parses
 * what it is sent; the vault logs each one under them, with the request's origin. A secret's
 * value comes back from here only when a member reveals it (revealEntry), logged first; a new
 * token, once, to the member who made it.
 */

const EnvSchema = z.enum(VAULT_ENVS);

/**
 * Adds an entry to the environment, for the workspaces picked (none, every workspace): true once
 * saved, "taken" when one of them already has a value for its name there.
 */
export async function addEntry({
	env,
	form,
}: {
	env: string;
	form: unknown;
}): Promise<true | "taken"> {
	const userId = await requireManagement();
	const key = await requireKey();
	const { name, kind, value, workspaces, note } = EntryFormSchema.parse(form);
	const entry = await models.vault.create({
		entry: { env: EnvSchema.parse(env), name, workspaces, kind, value, note: orNull(note) },
		key,
		userId,
		origin: originOf(await headers()),
	});
	if (entry === "taken") return "taken";
	revalidatePath(route("adminVault"));
	return true;
}

/**
 * Changes an entry's name, note and workspaces, and its value when a new one is given: true once
 * saved, "missing" when it was removed meanwhile, "taken" when, under its new name or in its new
 * workspaces, one of them already has a value for that name. A new name is written over the
 * entry's past rows in the log too (models/vault.ts).
 */
export async function changeEntry({
	id,
	form,
}: {
	id: string;
	form: unknown;
}): Promise<true | "missing" | "taken"> {
	const userId = await requireManagement();
	const key = await requireKey();
	const { name, value, workspaces, note } = ChangeSchema.parse(form);
	const entry = await models.vault.update({
		change: { id, name, ...newValue(value), workspaces, note: orNull(note) },
		key,
		userId,
		origin: originOf(await headers()),
	});
	if (entry === "missing" || entry === "taken") return entry;
	revalidatePath(route("adminVault"));
	return true;
}

/** What an import did: how many settings it added and replaced, or the names it could not take. */
export type Imported = { added: number; replaced: number } | { taken: string[] };

/**
 * Imports a pasted env file's settings into the environment (components/vault/bulk.ts reads it),
 * for the workspaces given, or every workspace (none): a name with an entry for exactly those
 * takes the new value and keeps its kind; one without is added as the kind given. When any name
 * has an entry for some workspaces overlapping them, nothing is saved, and those names come back.
 * Each setting saved is logged as an add or a change. A paste with a problem, setting nothing, or
 * setting more than MAX_BULK_SETTINGS is an error here: the import's form shows those first.
 *   "A=1\nB=2" for web, with B there for web → { added: 1, replaced: 1 }
 *   "A=1" for web, with A there for web and engine → { taken: ["A"] }
 *   "A=1" for engine and web, with A there for web and engine → { added: 0, replaced: 1 }
 */
export async function importEntries({
	env,
	kind,
	workspaces: asked,
	text,
}: {
	env: string;
	kind: string;
	workspaces: string[];
	text: string;
}): Promise<Imported> {
	const userId = await requireManagement();
	const key = await requireKey();
	const where = EnvSchema.parse(env);
	const as = z.enum(VAULT_KINDS).parse(kind);
	const workspaces = VaultEntryWorkspacesSchema.parse(asked);
	const { settings, problems } = readBulk(z.string().parse(text));
	if (problems.length > 0 || settings.length === 0 || settings.length > MAX_BULK_SETTINGS)
		throw new Error("The import has problems; its form shows them before sending");
	const places = await Promise.all(
		settings.map(async (setting) => ({
			setting,
			place: await models.vault.locate({ env: where, name: setting.name, workspaces }),
		})),
	);
	const taken = places.filter(({ place }) => place === "taken");
	if (taken.length > 0) return { taken: taken.map(({ setting }) => setting.name) };
	const origin = originOf(await headers());
	const outcomes = await Promise.all(
		places.map(({ setting, place }) =>
			importOne({
				env: where,
				kind: as,
				workspaces,
				setting,
				id: idOf(place),
				key,
				userId,
				origin,
			}),
		),
	);
	revalidatePath(route("adminVault"));
	return {
		added: outcomes.filter((outcome) => outcome === "added").length,
		replaced: outcomes.filter((outcome) => outcome === "replaced").length,
	};
}

/**
 * Saves one setting of an import where it goes: a change to its entry (`id`), or, with none, a new
 * one.
 */
async function importOne({
	env,
	kind,
	workspaces,
	setting,
	id,
	key,
	userId,
	origin,
}: {
	env: VaultEnv;
	kind: VaultKind;
	workspaces: string[];
	setting: BulkSetting;
	id: VaultEntryId | null;
	key: CryptoKey;
	userId: UserId;
	origin: VaultOrigin;
}): Promise<"added" | "replaced"> {
	const { name, value } = setting;
	if (id === null) {
		const entry = { env, name, workspaces, kind, value, note: null };
		await models.vault.create({ entry, key, userId, origin });
		return "added";
	}
	await models.vault.update({ change: { id, value }, key, userId, origin });
	return "replaced";
}

/** The entry an import's setting replaces: its id; null for one it adds ("free"). */
function idOf(place: { id: VaultEntryId } | "free" | "taken"): VaultEntryId | null {
	if (typeof place === "string") return null;
	return place.id;
}

/**
 * An entry's value, a secret's too, for the member of management who asked to see it: logged as
 * their reveal, with the request's origin, before it is read; null when it was removed meanwhile.
 *   revealEntry({ id: "3f2a…" }) → "dop_v1_…d242"
 */
export async function revealEntry({ id }: { id: string }): Promise<string | null> {
	const userId = await requireManagement();
	const key = await requireKey();
	return models.vault.reveal({
		id: VaultEntryIdSchema.parse(id),
		key,
		userId,
		origin: originOf(await headers()),
	});
}

/** Removes an entry; removing one already gone changes nothing. */
export async function removeEntry({ id }: { id: string }): Promise<null> {
	const userId = await requireManagement();
	await models.vault.remove({
		id: VaultEntryIdSchema.parse(id),
		userId,
		origin: originOf(await headers()),
	});
	revalidatePath(route("adminVault"));
	return null;
}

/** Declares a workspace, in every environment: true once saved, "taken" when there is one. */
export async function addWorkspace({ form }: { form: unknown }): Promise<true | "taken"> {
	const userId = await requireManagement();
	const { name } = WorkspaceFormSchema.parse(form);
	const made = await models.vault.createWorkspace({
		name,
		userId,
		origin: originOf(await headers()),
	});
	if (made === null) return "taken";
	revalidatePath(route("adminVaultWorkspaces"));
	revalidatePath(route("adminVault"));
	return true;
}

/**
 * Removes a workspace: "removed"; "in-use" while an entry is for it; "missing" when it was
 * removed meanwhile.
 */
export async function removeWorkspace({
	name,
}: {
	name: string;
}): Promise<"removed" | "in-use" | "missing"> {
	const userId = await requireManagement();
	const removed = await models.vault.removeWorkspace({
		name,
		userId,
		origin: originOf(await headers()),
	});
	revalidatePath(route("adminVaultWorkspaces"));
	revalidatePath(route("adminVault"));
	return removed;
}

/**
 * Makes a token that pulls the entries of the environments its form picks, and returns it: the
 * one time anyone sees it, as the vault keeps only its hash.
 */
export async function createToken({ form }: { form: unknown }): Promise<string> {
	const userId = await requireManagement();
	const { name, envs } = VaultTokenFormSchema.parse(form);
	const { secret } = await models.vault.createToken({
		token: { name, envs },
		userId,
		origin: originOf(await headers()),
	});
	revalidatePath(route("adminVaultTokens"));
	return secret;
}

/** Revokes a token: it pulls nothing from then on. */
export async function revokeToken({ id }: { id: string }): Promise<null> {
	const userId = await requireManagement();
	await models.vault.revokeToken({
		id: VaultTokenIdSchema.parse(id),
		userId,
		origin: originOf(await headers()),
	});
	revalidatePath(route("adminVaultTokens"));
	return null;
}

/** The vault's key; the pages say when it is not set, so an action without one is an error. */
async function requireKey(): Promise<CryptoKey> {
	const key = await readVaultKey();
	if (key === null) throw new Error("VAULT_KEY is not set");
	return key;
}

/** The change's value: null keeps the one the entry has; anything else, empty too, replaces it. */
function newValue(value: string | null): { value?: string } {
	if (value === null) return {};
	return { value };
}
