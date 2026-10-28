import { ApplicationFailure } from "@temporalio/activity";
import { CloudflareEmail } from "@xhire/api";
import { route } from "@xhire/common";
import { models } from "@xhire/db/node";
import { type ReminderLine, renderEmail } from "@xhire/email";

import { readOrganizationName, readRecipient } from "@/clients/clerk";
import { config } from "@/config";

/**
 * The assessment activities, each one step of the application workflow: inviting the candidate
 * and emailing them their invitation and reminders, in the language they applied in, then marking
 * them dormant once the reminders give up.
 */

/**
 * Invites the candidate to their job's assessment (models.attempts.invite), and gives when they
 * were: the first invitation's, on a retry.
 */
export async function inviteToAssessment(args: {
	applicationId: string;
	invitedAt: number;
}): Promise<number> {
	const { invitedAt } = await models.attempts.invite(args);
	return invitedAt;
}

/** Marks the candidate's attempt dormant (models.attempts.markDormant). */
export async function markAttemptDormant(args: {
	applicationId: string;
	dormantAt: number;
	line: ReminderLine;
}): Promise<void> {
	await models.attempts.markDormant(args);
}

/** An email about the assessment: the invitation, or a reminder on one of its lines. */
export type AssessmentEmail =
	| { template: "assessment" }
	| { template: "reminder"; line: ReminderLine };

/**
 * Emails the application's candidate, by their first name, about the job's assessment, with the
 * link to it. An unknown application or job, or a candidate with no name or email, fails without
 * retry. Cloudflare keeps no idempotency keys, so a send retried after a timeout may arrive twice.
 */
export async function sendAssessmentEmail({
	applicationId,
	email,
}: {
	applicationId: string;
	email: AssessmentEmail;
}): Promise<void> {
	const application = await models.applications.byId(applicationId);
	if (application === null)
		throw ApplicationFailure.nonRetryable(`No application ${applicationId}`, "ApplicationNotFound");
	const [job, recipient] = await Promise.all([
		models.jobs.byId(application.jobId),
		readRecipient(application.userId),
	]);
	if (job === null || job.role === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId} has lost its job, or its title`,
			"ApplicationIncomplete",
		);
	if (recipient === null || recipient.firstName === null || recipient.email === null)
		throw ApplicationFailure.nonRetryable(
			`The candidate of application ${applicationId} has no name or email`,
			"CandidateUnreachable",
		);
	const rendered = await renderEmail({
		...email,
		locale: application.locale,
		name: recipient.firstName,
		role: job.role,
		company: await readOrganizationName(job.orgId),
		link: route("cAssessment", { id: applicationId }, { origin: config.app().url }),
	});
	await new CloudflareEmail(config.cloudflare()).send({ to: recipient.email, ...rendered });
}
