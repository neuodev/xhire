"use server";

import { auth, clerkClient, type OrganizationMembership, type User } from "@clerk/nextjs/server";
import {
	type ApplicationId,
	ApplicationIdSchema,
	asUserId,
	cached,
	JobIdSchema,
	type OrgId,
	type RetryPolicy,
	route,
	safeRetry,
	type UserId,
} from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { firstOrganization, requireRecruiter } from "@/auth/recruiter";
import { isDev } from "@/env";

/**
 * Development only: the command palette's "Sign in as …" commands (components/dev/commands.tsx),
 * which switch between the Clerk development instance's accounts, a recruiter and a candidate
 * say, without typing an email and its code each time; and the two sides of an application
 * switching to each other on it (components/dev/side.tsx): the recruiter's applicant page's
 * "View the application as the candidate", the candidate's application page's "View the
 * application as the recruiter". A server action is an endpoint
 * anyone can call, so each one refuses outside `next dev`: a production build never hands out a
 * way into someone else's account.
 */

/** The most accounts the palette lists, the most recently signed in first. */
const MAX_ACCOUNTS = 20;

/**
 * How long a sign-in token lasts, in seconds: the browser uses it the moment it has it, so a
 * minute is plenty, and one left in the history is useless soon after.
 */
const TICKET_SECONDS = 60;

/**
 * The most organization memberships read for the whole development instance, in one request:
 * Clerk's largest page, far more than the instance's test accounts have.
 */
const MAX_MEMBERSHIPS = 500;

/**
 * How a request to Clerk is tried again: the development instance limits how many requests it
 * takes in a few seconds, and one refused for it goes through after a short wait. 3 attempts,
 * waiting 2 s, then 4.
 */
const CLERK_RETRY: RetryPolicy = {
	maximumAttempts: 3,
	initialInterval: "2s",
	backoffCoefficient: 2,
	maximumInterval: "4s",
};

/** An account of the development instance, as the palette lists it. */
export type Account = {
	id: UserId;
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
 * Every account, read from Clerk (readAccounts) and kept in the dev server's memory for ten
 * minutes (cached), so opening the palette again asks Clerk nothing: an account made since shows
 * up within ten minutes, or at once once `next dev` restarts. The palette opening twice at once
 * asks Clerk once; a read that fails is not kept, so the next opening asks again.
 */
const keptAccounts = cached(readAccounts, "10m");

/**
 * The development instance's accounts, the most recently signed in first, without the one signed
 * in now, which there is no switching to:
 *   signed in as sara@example.com  → [Omar Adel <omar@example.com>, mona@example.com]
 *   signed out                     → every account, sara@example.com included
 */
export async function listAccounts(): Promise<Account[]> {
	if (!isDev()) throw new Error("Switching accounts is for development only");
	const { userId } = await auth();
	const accounts = await keptAccounts();
	return accounts.filter((account) => account.id !== userId);
}

/**
 * Every account, read from Clerk: two requests, the accounts and every organization membership of
 * the instance, rather than one per account, which soon ran into Clerk's limit; each tried again
 * when refused (CLERK_RETRY).
 */
async function readAccounts(): Promise<Account[]> {
	const clerk = await clerkClient();
	const [users, memberships] = await Promise.all([
		safeRetry(
			() => clerk.users.getUserList({ limit: MAX_ACCOUNTS, orderBy: "-last_sign_in_at" }),
			CLERK_RETRY,
		).unwrap(),
		safeRetry(
			() => clerk.organizations.getInstanceOrganizationMembershipList({ limit: MAX_MEMBERSHIPS }),
			CLERK_RETRY,
		).unwrap(),
	]);
	const organizations = organizationsByUser(memberships.data);
	return users.data.map((user) => toAccount(user, organizationsOf(organizations, user.id)));
}

/** The organizations the user belongs to: none for a candidate, or a recruiter mid-onboarding. */
function organizationsOf(byUser: Map<string, string[]>, userId: string): string[] {
	const names = byUser.get(userId);
	if (names === undefined) return [];
	return names;
}

/**
 * The names of the organizations each user belongs to, by their user ID:
 *   [Sara in Acme, Sara in Nile, Omar in Acme] → { sara: [Acme, Nile], omar: [Acme] }
 * A membership Clerk gives without its user is left out.
 */
function organizationsByUser(memberships: OrganizationMembership[]): Map<string, string[]> {
	const named = memberships.flatMap((membership) => {
		const userId = membership.publicUserData?.userId;
		if (userId === undefined) return [];
		return [{ userId, name: membership.organization.name }];
	});
	const byUser = Map.groupBy(named, (membership) => membership.userId);
	return new Map(
		[...byUser.entries()].map(([userId, members]) => [userId, members.map(({ name }) => name)]),
	);
}

/** A Clerk user as the palette lists them, with the organizations they belong to. */
function toAccount(user: User, organizations: string[]): Account {
	return { id: asUserId(user.id), name: nameOf(user), email: emailOf(user), organizations };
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

	const orgId = await firstOrganization(userId);
	const token = await signInToken({ userId, ...(orgId === null ? {} : { orgId }) });
	return `${route("signIn")}?${new URLSearchParams({ __clerk_ticket: token })}`;
}

/** The application the recruiter is looking at: the job, and the application to it. */
const ApplicationSchema = z.strictObject({
	jobId: JobIdSchema,
	applicationId: ApplicationIdSchema,
});

/**
 * Where the browser goes to switch from the recruiter's applicant page to the candidate's own
 * account, landing on the same application as they see it: a sign-in token for the candidate,
 * then their application page as where <SignIn /> goes once it has traded the token
 * (`redirect_url`, which wins over the provider's fallback). Only an application to a job of the
 * recruiter's own organization:
 *   /sign-in?__clerk_ticket=eyJhbGciOi…&redirect_url=%2Fc%2Fapplications%2F7b1c…
 */
export async function candidateSignInUrl(
	application: z.input<typeof ApplicationSchema>,
): Promise<string> {
	if (!isDev()) throw new Error("Switching accounts is for development only");
	const { jobId, applicationId } = ApplicationSchema.parse(application);
	const { orgId } = await requireRecruiter();
	const applicant = await models.applications.viewForOrg({ orgId, jobId, id: applicationId });
	if (applicant === null) throw new Error("No such application to the organization's job");

	const token = await signInToken({ userId: applicant.userId });
	return `${route("signIn")}?${new URLSearchParams({
		__clerk_ticket: token,
		redirect_url: route("cApplication", { id: applicationId }),
	})}`;
}

/**
 * Where the browser goes to switch from the candidate's application page to the recruiter's
 * account, landing on the same application as the recruiter sees it: a sign-in token for the
 * recruiter who created the job, their session in the job's organization, then the applicant page
 * as where <SignIn /> goes once it has traded the token. Only the candidate's own application:
 *   /sign-in?__clerk_ticket=eyJhbGciOi…&redirect_url=%2Fr%2Fjobs%2F4e2a…%2Fapplicants%2F7b1c…
 */
export async function recruiterSignInUrl(applicationId: ApplicationId): Promise<string> {
	if (!isDev()) throw new Error("Switching accounts is for development only");
	const id = ApplicationIdSchema.parse(applicationId);
	const { userId } = await requireCandidate();
	const application = await models.applications.view(userId, id);
	if (application === null) throw new Error("No such application of the candidate's");
	const job = await models.jobs.byId(application.jobId);
	if (job === null) throw new Error("The application's job is gone");

	const token = await signInToken({ userId: job.createdBy, orgId: job.orgId });
	return `${route("signIn")}?${new URLSearchParams({
		__clerk_ticket: token,
		redirect_url: route("rApplicant", { id: job.id, applicationId: id }),
	})}`;
}

/**
 * A single-use token signing the user in, for a minute (TICKET_SECONDS); with `orgId`, their
 * session starts in that organization.
 */
async function signInToken(ticket: { userId: UserId; orgId?: OrgId }): Promise<string> {
	const { token } = await (await clerkClient()).signInTokens.createSignInToken({
		...ticket,
		expiresInSeconds: TICKET_SECONDS,
	});
	return token;
}
