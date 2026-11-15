"use server";

import { type AuthSessionId, AuthSessionIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { endSession, protect } from "@/auth/session";

/**
 * Signs out on this browser. The caller then opens sign-in (auth/signout.ts, openSignIn), so a
 * failure can be told where the click was, as a redirect from here could not.
 */
export async function signOut(): Promise<void> {
	await endSession();
}

/**
 * Signs out one of the user's browsers, from their settings: this one, its cookie cleared too, or
 * another, signed out there. The page then shows what is left.
 */
export async function signOutOf(id: AuthSessionId): Promise<void> {
	const signedIn = await protect();
	const target = AuthSessionIdSchema.parse(id);
	if (target === signedIn.session.id) return endSession();
	await models.sessions.endOne({ userId: signedIn.user.id, id: target });
}

/** Signs out every browser of the user's but this one. */
export async function signOutOthers(): Promise<void> {
	const signedIn = await protect();
	await models.sessions.endOthers({ userId: signedIn.user.id, id: signedIn.session.id });
}
