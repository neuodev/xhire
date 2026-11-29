"use server";

import {
	type ApplicationId,
	ApplicationIdSchema,
	JobIdSchema,
	route,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import type { Session, User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { requireDevTools } from "@/auth/preview";
import { requireRecruiter } from "@/auth/recruiter";
import { auth, endSession, readFirstCompany, startSession } from "@/auth/session";
import { PREVIEW_EMAILS } from "@/deployment/allowlist";
import { readCurrentDeployment } from "@/deployment/current";

/**
 * The development tools' account switching (auth/preview.ts): the command palette's "Sign in as …"
 * commands (components/dev/commands.tsx), which sign in as another user in D1 with no email or
 * code to type; and the two sides of an application switching to each other on it
 * (components/dev/side.tsx).
 *
 * A server action is an endpoint anyone can call, so each one throws outside the development
 * tools' reach (requireDevTools). On preview, only the accounts on its allowlist are switched to
 * (requireSwitchableAccount), so nobody there gets a way into anyone else's account.
 *   next dev                      → any user in D1
 *   preview, an allowlisted user  → the allowlisted accounts only
 *   xhire.net                     → throws
 */

/**
 * The most accounts the palette lists, the newest first: a shortcut to the latest few to become,
 * not a list of everyone, so it is cut here rather than paged.
 */
const MAX_ACCOUNTS = 20;

/**
 * The accounts to switch to, without the one signed in now, which there is no switching to; on
 * preview, the allowlisted ones alone:
 *   next dev, signed in as galal@xhire.net    → [omar@xhire.net, ahmed@xhire.net]
 *   preview, signed in as me@ahmedghait.com   → [me@ahmedibrahim.dev, galalqassas0@gmail.com]
 */
export async function listAccounts(): Promise<User[]> {
	await requireDevTools();
	const signedIn = await auth();
	const users = await readSwitchableAccounts();
	return users.filter((user) => user.id !== signedIn?.user.id);
}

/** Signs in as the user, in the company they joined first, as signing in does. */
export async function signInAs(id: UserId): Promise<void> {
	await requireDevTools();
	const userId = UserIdSchema.parse(id);
	await switchTo({ userId, orgId: await readFirstCompany(userId) });
}

/** The application the recruiter is looking at: the job, and the application to it. */
const ApplicationSchema = z.strictObject({
	jobId: JobIdSchema,
	applicationId: ApplicationIdSchema,
});

/**
 * From the recruiter's applicant page to the candidate's own account: signs in as the applicant
 * and gives their page of the application. Only an application to a job of the recruiter's own
 * organization:
 *   → /c/applications/7b1c…
 */
export async function viewAsCandidate(
	application: z.input<typeof ApplicationSchema>,
): Promise<string> {
	await requireDevTools();
	const { jobId, applicationId } = ApplicationSchema.parse(application);
	const { orgId } = await requireRecruiter();
	const applicant = await models.applications.viewForOrg({ orgId, jobId, id: applicationId });
	if (applicant === null) throw new Error("No such application to the organization's job");

	await switchTo({ userId: applicant.userId, orgId: null });
	return route("cApplication", { id: applicationId });
}

/**
 * From the candidate's application page to the recruiter's account: signs in as the recruiter who
 * created the job, in its organization, and gives their page of the application. Only the
 * candidate's own application:
 *   → /r/jobs/4e2a…/applicants/7b1c…
 */
export async function viewAsRecruiter(applicationId: ApplicationId): Promise<string> {
	await requireDevTools();
	const id = ApplicationIdSchema.parse(applicationId);
	const { userId } = await requireCandidate();
	const application = await models.applications.view(userId, id);
	if (application === null) throw new Error("No such application of the candidate's");
	const job = await models.jobs.readJob(application.jobId);
	if (job === null) throw new Error("The application's job is gone");

	await switchTo({ userId: job.createdBy, orgId: job.orgId });
	return route("rApplicant", { id: job.id, applicationId: id });
}

/** The accounts this deployment may switch to: preview's allowlisted ones, or the newest in D1. */
function readSwitchableAccounts(): Promise<User[]> {
	if (readCurrentDeployment() === "preview") return readPreviewAccounts();
	return models.users.list(MAX_ACCOUNTS);
}

/**
 * The accounts on preview's allowlist, each by its verified email; an email nobody signed up with
 * on preview yet is left out:
 *   [me@ahmedghait.com signed up, me@ahmedibrahim.dev not] → [me@ahmedghait.com's account]
 */
async function readPreviewAccounts(): Promise<User[]> {
	const found = await Promise.all(
		[...PREVIEW_EMAILS].map((email) => models.users.findVerified(email)),
	);
	const ids = found.flatMap((user) => (user === null ? [] : [user.id]));
	return models.users.byIds(ids);
}

/**
 * Throws for an account this deployment may not switch to: on preview, one not on its allowlist;
 * under `next dev`, any account may be switched to.
 *   preview, me@ahmedibrahim.dev  → passes
 *   preview, a customer's account → throws
 */
async function requireSwitchableAccount(userId: UserId): Promise<void> {
	if (readCurrentDeployment() !== "preview") return;
	const accounts = await readPreviewAccounts();
	const allowed = accounts.some((account) => account.id === userId);
	if (!allowed) throw new Error("On preview, only accounts on its allowlist can be switched to");
}

/** Signs out of this browser's session, then in as the user, once they may be switched to. */
async function switchTo(session: Pick<Session, "userId" | "orgId">): Promise<void> {
	await requireSwitchableAccount(session.userId);
	await endSession();
	await startSession(session);
}
