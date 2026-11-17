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
	safe,
	type UserId,
} from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { isAllowedOnPreview, requireDevTools } from "@/auth/preview";
import { firstOrganization, requireRecruiter } from "@/auth/recruiter";
import { PREVIEW_EMAILS } from "@/deployment/allowlist";
import { readCurrentDeployment } from "@/deployment/current";

/**
 * The development tools' account switching (auth/preview.ts): the command palette's "Sign in as …"
 * commands (components/dev/commands.tsx), which switch between accounts, a recruiter and a
 * candidate say, without typing an email and its code each time; and the two sides of an
 * application switching to each other on it (components/dev/side.tsx): the recruiter's applicant
 * page's "View the application as the candidate", the candidate's application page's "View the
 * application as the recruiter".
 *
 * A server action is an endpoint anyone can call, so each one throws outside the development
 * tools' reach (requireDevTools). Preview shares production's Clerk, so there every sign-in token
 * is for an account on its allowlist alone (signInToken): nobody on preview gets a way into a
 * customer's account.
 *   next dev                      → any account of the development instance
 *   preview, an allowlisted user  → the allowlisted accounts only
 *   xhire.net                     → throws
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
 * The accounts the palette lists, read from Clerk (readAccounts) and cached in the server's
 * memory for ten minutes, so opening the palette again asks Clerk nothing: an account made since
 * shows up within ten minutes, or at once once the server restarts. The palette opening twice at
 * once asks Clerk once; a read that fails is not cached, so the next opening asks again.
 *   cachedAccounts         the development instance's most recently signed in (`next dev`)
 *   cachedPreviewAccounts  the accounts with an email on preview's allowlist
 */
const cachedAccounts = cached(() => readAccounts({ orderBy: "-last_sign_in_at" }), "10m");
const cachedPreviewAccounts = cached(
	() => readAccounts({ emailAddress: [...PREVIEW_EMAILS] }),
	"10m",
);

/**
 * The accounts to switch to, the most recently signed in first, without the one signed in now,
 * which there is no switching to; on preview, the allowlisted ones alone:
 *   next dev, signed in as galal@example.com  → [Omar Adel <omar@example.com>, hesham@example.com]
 *   next dev, signed out                      → every account, galal@example.com included
 *   preview, signed in as me@ahmedghait.com   → [me@ahmedibrahim.dev, galalqassas0@gmail.com]
 */
export async function listAccounts(): Promise<Account[]> {
	await requireDevTools();
	const session = await auth();
	const accounts = await readSwitchableAccounts();
	return accounts.filter((account) => account.id !== session.userId);
}

/** The accounts this deployment may switch to: preview's allowlisted ones, or the development instance's. */
function readSwitchableAccounts(): Promise<Account[]> {
	if (readCurrentDeployment() === "preview") return cachedPreviewAccounts();
	return cachedAccounts();
}

/**
 * Accounts, read from Clerk, up to MAX_ACCOUNTS of those `query` names: two requests, the accounts
 * and every organization membership of the instance, rather than one per account, which soon ran
 * into Clerk's limit; each tried again when Clerk answers with an error (CLERK_RETRY).
 *   { orderBy: "-last_sign_in_at" }            → the 20 most recently signed in
 *   { emailAddress: ["me@ahmedghait.com", …] } → the accounts with those emails
 */
async function readAccounts(query: {
	orderBy?: "-last_sign_in_at";
	emailAddress?: string[];
}): Promise<Account[]> {
	const clerk = await clerkClient();
	const [users, memberships] = await Promise.all([
		safe(() => clerk.users.getUserList({ ...query, limit: MAX_ACCOUNTS }), CLERK_RETRY).unwrap(),
		safe(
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
 *   [Galal in Acme, Galal in Nile, Omar in Acme] → { galal: [Acme, Nile], omar: [Acme] }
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
 *   "Galal", "Ali"  → "Galal Ali"
 *   "Galal", null   → "Galal"
 *   null, null      → null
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
	await requireDevTools();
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
	await requireDevTools();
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
	await requireDevTools();
	const id = ApplicationIdSchema.parse(applicationId);
	const { userId } = await requireCandidate();
	const application = await models.applications.view(userId, id);
	if (application === null) throw new Error("No such application of the candidate's");
	const job = await models.jobs.readJob(application.jobId);
	if (job === null) throw new Error("The application's job is gone");

	const token = await signInToken({ userId: job.createdBy, orgId: job.orgId });
	return `${route("signIn")}?${new URLSearchParams({
		__clerk_ticket: token,
		redirect_url: route("rApplicant", { id: job.id, applicationId: id }),
	})}`;
}

/**
 * A single-use token signing the user in, for a minute (TICKET_SECONDS); with `orgId`, their
 * session starts in that organization. On preview, only for an account on its allowlist
 * (requireSwitchableAccount), as its Clerk is production's.
 */
async function signInToken(ticket: { userId: UserId; orgId?: OrgId }): Promise<string> {
	await requireSwitchableAccount(ticket.userId);
	const clerk = await clerkClient();
	const signIn = await clerk.signInTokens.createSignInToken({
		...ticket,
		expiresInSeconds: TICKET_SECONDS,
	});
	return signIn.token;
}

/**
 * Throws for an account this deployment may not switch to: on preview, one not on its allowlist;
 * under `next dev`, any account may be switched to.
 *   preview, me@ahmedibrahim.dev  → passes
 *   preview, a customer's account → throws
 */
async function requireSwitchableAccount(userId: UserId): Promise<void> {
	if (readCurrentDeployment() !== "preview") return;
	const allowed = await isAllowedOnPreview(userId);
	if (!allowed) throw new Error("On preview, only accounts on its allowlist can be switched to");
}
