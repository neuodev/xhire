"use server";

import {
	type ApplicationId,
	ApplicationIdSchema,
	isDev,
	JobIdSchema,
	route,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import type { Session, User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { requireRecruiter } from "@/auth/recruiter";
import { auth, endSession, readFirstCompany, startSession } from "@/auth/session";

/**
 * Development only: the command palette's "Sign in as …" commands (components/dev/commands.tsx),
 * which sign in as any user in D1 with no email or code to type; and the
 * two sides of an application switching to each other on it (components/dev/side.tsx). A server
 * action is an endpoint anyone can call, so each one refuses outside `next dev`: a production
 * build never hands out a way into someone else's account.
 */

/** The most accounts the palette lists, the newest first. */
const MAX_ACCOUNTS = 20;

/**
 * The newest users, without the one signed in now, which there is no switching to:
 *   signed in as galal@xhire.net  → [omar@xhire.net, ahmed@xhire.net]
 */
export async function listAccounts(): Promise<User[]> {
	assertDev();
	const signedIn = await auth();
	const users = await models.users.list(MAX_ACCOUNTS);
	return users.filter((user) => user.id !== signedIn?.user.id);
}

/** Signs in as the user, in the company they joined first, as signing in does. */
export async function signInAs(id: UserId): Promise<void> {
	assertDev();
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
	assertDev();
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
	assertDev();
	const id = ApplicationIdSchema.parse(applicationId);
	const { userId } = await requireCandidate();
	const application = await models.applications.view(userId, id);
	if (application === null) throw new Error("No such application of the candidate's");
	const job = await models.jobs.readJob(application.jobId);
	if (job === null) throw new Error("The application's job is gone");

	await switchTo({ userId: job.createdBy, orgId: job.orgId });
	return route("rApplicant", { id: job.id, applicationId: id });
}

/** Signs out of this browser's session, then in as the user. */
async function switchTo(session: Pick<Session, "userId" | "orgId">): Promise<void> {
	await endSession();
	await startSession(session);
}

/** Refuses outside `next dev`. */
function assertDev(): void {
	if (!isDev()) throw new Error("Switching accounts is for development only");
}
