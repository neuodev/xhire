"use server";

import { auth, clerkClient, type User } from "@clerk/nextjs/server";
import { asUserId, route } from "@xhire/common";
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
	const token = await signInToken({ userId, ...(orgId === null ? {} : { orgId }) });
	return `${route("signIn")}?${new URLSearchParams({ __clerk_ticket: token })}`;
}

/** The application the recruiter is looking at: the job, and the application to it. */
const ApplicationSchema = z.strictObject({ jobId: z.uuid(), applicationId: z.uuid() });

/**
 * Where the browser goes to switch from the recruiter's applicant page to the candidate's own
 * account, landing on the same application as they see it: a sign-in token for the candidate,
 * then their application page as where <SignIn /> goes once it has traded the token
 * (`redirect_url`, which wins over the provider's fallback). Only an application to a job of the
 * recruiter's own organization:
 *   /sign-in?__clerk_ticket=eyJhbGciOi…&redirect_url=%2Fc%2Fapplications%2F7b1c…
 */
export async function candidateSignInUrl(application: {
	jobId: string;
	applicationId: string;
}): Promise<string> {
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
export async function recruiterSignInUrl(applicationId: string): Promise<string> {
	if (!isDev()) throw new Error("Switching accounts is for development only");
	const id = z.uuid().parse(applicationId);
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
async function signInToken(ticket: { userId: string; orgId?: string }): Promise<string> {
	const { token } = await (await clerkClient()).signInTokens.createSignInToken({
		...ticket,
		expiresInSeconds: TICKET_SECONDS,
	});
	return token;
}
