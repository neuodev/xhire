import "server-only";

import type { User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";

import { auth } from "@/auth/session";

/** Who analytics ties a page's events to: the signed-in user and their type. */
export type Identity = Pick<User, "id" | "type">;

/** The signed-in user as analytics knows them, or null for a visitor. */
export async function readIdentity(): Promise<Identity | null> {
	const session = await auth();
	if (session === null) return null;
	return { id: session.userId, type: await models.users.readType(session.userId) };
}
