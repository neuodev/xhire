import "server-only";

import type { User } from "@xhire/db/schemas";

import { auth } from "@/auth/session";

/** Who analytics ties a page's events to: the signed-in user and their type. */
export type Identity = Pick<User, "id" | "type">;

/** The signed-in user as analytics knows them, read with their session, or null for a visitor. */
export async function readIdentity(): Promise<Identity | null> {
	const signedIn = await auth();
	if (signedIn === null) return null;
	return signedIn.user;
}
