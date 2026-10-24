import "server-only";

import { asUserId, type UserId } from "@xhire/common";
import {
	models,
	type VaultAccess,
	type VaultEntry,
	type VaultEnv,
	type VaultFilter,
	type VaultToken,
	type VaultWorkspace,
} from "@xhire/db/worker";
import { headers } from "next/headers";

import { readManagement } from "@/auth/management";
import type { Person } from "@/components/applicants/person";
import { readPeople } from "@/server/people";
import { readVaultKey } from "@/vault/key";
import { originOf } from "@/vault/origin";

/**
 * What /admin/vault's pages read, for the member of management signed in (the caller has checked
 * them with requireManagement). Reading an environment's entries is an access the vault logs,
 * under the member and the request's origin. Everyone who acted comes with their name from Clerk.
 */

/** People by user id, as Clerk knows them; one whose account is gone is missing. */
export type People = Record<string, Person>;

/**
 * One environment's page: its entries, every declared workspace, the tokens that pull it, alone or
 * with others (newest first), and who changed them.
 */
export type VaultPage = {
	entries: VaultEntry[];
	workspaces: VaultWorkspace[];
	tokens: VaultToken[];
	people: People;
};

/** A page of the log, whether there is a later one, and the people and tokens it names. */
export type LogPage = {
	accesses: VaultAccess[];
	more: boolean;
	people: People;
	tokens: Record<string, VaultToken>;
};

/** The environment's page, as the member views it; null when VAULT_KEY is not set. */
export async function readVault({
	env,
	userId,
}: {
	env: VaultEnv;
	userId: UserId;
}): Promise<VaultPage | null> {
	const key = await readVaultKey();
	if (key === null) return null;
	const origin = originOf(await headers());
	const [entries, workspaces, tokens] = await Promise.all([
		models.vault.entries({ env, key, userId, origin }),
		models.vault.workspaces(),
		models.vault.tokens(),
	]);
	const own = tokens.filter((token) => token.envs.includes(env));
	const ids = [
		...entries.map((entry) => entry.updatedBy),
		...own.flatMap((token) => [token.createdBy, token.revokedBy]),
	];
	return { entries, workspaces, tokens: own, people: await peopleOf(ids) };
}

/** A page of the log, from 1, filtered as asked. */
export async function readLog({
	filter,
	page,
}: {
	filter: VaultFilter;
	page: number;
}): Promise<LogPage> {
	const [{ accesses, more }, tokens] = await Promise.all([
		models.vault.access({ filter, page }),
		models.vault.tokens(),
	]);
	return {
		accesses,
		more,
		people: await peopleOf(accesses.map((access) => access.userId)),
		tokens: Object.fromEntries(tokens.map((token) => [token.id, token])),
	};
}

/**
 * The people with these ids, each once; nulls are skipped. Management's members come from the
 * list the management check already read (readManagement), so a page asks Clerk nothing more;
 * only someone who has left our team since is looked up.
 */
async function peopleOf(ids: (string | null)[]): Promise<People> {
	const members = await readManagement();
	const userIds = [...new Set(ids)].map(userIdOf).filter((id) => id !== null);
	const former = await formerMembers(userIds.filter((id) => !members.has(id)));
	return Object.fromEntries([...members, ...former]);
}

/**
 * People who acted in the vault but are no longer in management, from Clerk; none, without a
 * call.
 */
async function formerMembers(userIds: UserId[]): Promise<Map<string, Person>> {
	if (userIds.length === 0) return new Map();
	return readPeople(userIds);
}

/** An id as a user id; null for a null, or anything Clerk would not have made. */
function userIdOf(id: string | null): UserId | null {
	if (id === null) return null;
	return asUserId(id);
}
