"use server";

import { auth, clerkClient, type User } from "@clerk/nextjs/server";
import { asUserId, route } from "@xhire/common";

import { firstOrganization } from "@/auth/recruiter";
import { isDev } from "@/env";

/**
 * Development only: the command palette's "Sign in as …" commands (components/dev/commands.tsx),
 * which switch between the Clerk development instance's accounts, a recruiter and a candidate
 * say, without typing an email and its code each time. A server action is an endpoint anyone
 * can call, so each one refuses outside `next dev`: a production build never hands out a way
 * into someone else's account.
 */

/** The most accounts the palette lists, the most recently signed in first. */
const MAX_ACCOUNTS = 20;

/**
 * How long a sign-in token lasts, in seconds: the browser uses it the moment it has it, so a
 * minute is plenty, and one left in the history is useless soon after.
 */
const TICKET_SECONDS = 60;

/** The most organizations the palette names for one account. */
const MAX_ORGANIZATIONS = 10;

/** An account of the development instance, as the palette lists it. */
export type Account = {
	id: string;
	/** The first and last name, or null while the account has neither. */
	name: string | null;
	/** The primary email, or the user ID for an account without one. */
	email: string;
	/**
	 * The names of the organizations the account belongs to: a recruiter's company; none for a
	 * candidate, or a recruiter mid-onboarding.
	 */
	organizations: string[];
};

/**
 * The development instance's accounts, read from Clerk, the most recently signed in first,
 * without the one signed in now, which there is no switching to:
 *   signed in as sara@example.com  → [Omar Adel <omar@example.com>, mona@example.com]
 *   signed out                     → every account, sara@example.com included
 */
export async function listAccounts(): Promise<Account[]> {
	if (!isDev()) throw new Error("Switching accounts is for development only");
	const { userId } = await auth();
	const { data } = await (await clerkClient()).users.getUserList({
		limit: MAX_ACCOUNTS,
		orderBy: "-last_sign_in_at",
	});
	return Promise.all(data.filter((user) => user.id !== userId).map(toAccount));
}

/** A Clerk user as the palette lists them, with the organizations they belong to. */
async function toAccount(user: User): Promise<Account> {
	const { data } = await (await clerkClient()).users.getOrganizationMembershipList({
		userId: user.id,
		limit: MAX_ORGANIZATIONS,
	});
	return {
		id: user.id,
		name: nameOf(user),
		email: emailOf(user),
		organizations: data.map((membership) => membership.organization.name),
	};
}

/**
 * The user's first and last name, whichever they have, or null with neither:
 *   "Sara", "Ali"  → "Sara Ali"
 *   "Sara", null   → "Sara"
 *   null, null     → null
 */
function nameOf(user: User): string | null {
	const name = [user.firstName, user.lastName]
		.filter((part) => part !== null)
		.join(" ")
		.trim();
	if (name === "") return null;
	return name;
}

/** The user's primary email, or their user ID for an account signed up without one. */
function emailOf(user: User): string {
	const email = user.primaryEmailAddress;
	if (email === null) return user.id;
	return email.emailAddress;
}

/**
 * Where the browser goes to sign in as the account: Clerk's sign-in page, holding a single-use
 * token (`__clerk_ticket`) that its <SignIn /> trades for a session, with no email or code
 * asked. A recruiter's token also makes their company the active organization, so they land on
 * their jobs rather than onboarding:
 *   /sign-in?__clerk_ticket=eyJhbGciOi…
 */
export async function signInUrl(accountId: string): Promise<string> {
	if (!isDev()) throw new Error("Switching accounts is for development only");
	const userId = asUserId(accountId);
	if (userId === null) throw new Error(`Unexpected Clerk user ID: ${accountId}`);

	const orgId = await firstOrganization(userId);
	const { token } = await (await clerkClient()).signInTokens.createSignInToken({
		userId,
		expiresInSeconds: TICKET_SECONDS,
		...(orgId === null ? {} : { orgId }),
	});
	return `${route("signIn")}?${new URLSearchParams({ __clerk_ticket: token })}`;
}
