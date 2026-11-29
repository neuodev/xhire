"use server";

import { type AuthSessionId, AuthSessionIdSchema, route } from "@xhire/common";
import { CursorSchema, type Page, type Session } from "@xhire/db/schemas";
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

/** How many browsers a page of the settings' Sessions section holds. */
const SESSIONS_PER_PAGE = 20;

/**
 * A page of the browsers the user is signed in on, the most recently used first: the first with
 * `after` null, then each after the cursor the page before gave (Page, scrolled on with usePages).
 */
export async function loadSessions(after: string | null): Promise<Page<Session>> {
	const signedIn = await protect();
	return models.sessions.list({
		userId: signedIn.user.id,
		limit: SESSIONS_PER_PAGE,
		after: CursorSchema.nullable().parse(after),
	});
}

/** Signs out every browser of the user's but this one. */
export async function signOutOthers(): Promise<void> {
	const signedIn = await protect();
	await models.sessions.endOthers({ userId: signedIn.user.id, id: signedIn.session.id });
}
