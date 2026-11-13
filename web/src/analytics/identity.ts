import "server-only";

import type { User } from "@xhire/db/schemas";

import { readViewer } from "@/auth/session";

/** Who analytics ties a page's events to: the signed-in user and their type. */
export type Identity = Pick<User, "id" | "type">;

/**
 * The signed-in user as analytics knows them, read with their session; null for a visitor, or when
 * D1 cannot tell, which leaves the page anonymous rather than broken (it renders in the root layout).
 */
export async function readIdentity(): Promise<Identity | null> {
	const signedIn = await readViewer();
	if (signedIn === null) return null;
	return signedIn.user;
}
