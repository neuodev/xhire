"use server";

import { type AuthSessionId, AuthSessionIdSchema, route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { redirect } from "next/navigation";

import { endSession, protect } from "@/auth/session";

/**
 * Signs out on this browser, then opens sign-in in the same response, so the page left is never
 * rendered again for nothing. The redirect comes only once the session has ended: a failure
 * reaches the caller first, to be told where the click was. The caller's promise is rejected
 * with Next's redirect as its router follows it (navigation.ts, isNavigation).
 */
export async function signOut(): Promise<never> {
	await endSession();
	redirect(route("signIn"));
}

/**
 * Signs out one of the user's browsers, from their settings: this one, as signOut does, or
 * another, signed out there. The page then shows what is left.
 */
export async function signOutOf(id: AuthSessionId): Promise<void> {
	const signedIn = await protect();
	const target = AuthSessionIdSchema.parse(id);
	if (target === signedIn.session.id) return signOut();
	await models.sessions.endOne({ userId: signedIn.user.id, id: target });
}

/** Signs out every browser of the user's but this one. */
export async function signOutOthers(): Promise<void> {
	const signedIn = await protect();
	await models.sessions.endOthers({ userId: signedIn.user.id, id: signedIn.session.id });
}
