import { ApplicationFailure } from "@temporalio/activity";
import { type ApplicationId, type InterviewKind, route } from "@xhire/common";
import { models } from "@xhire/db/node";
import { type InterviewReminderType, type ReminderType, renderEmail } from "@xhire/email";

import { readContact } from "@/clients/clerk";
import { sendEmail } from "@/clients/email";
import { config } from "@/config";

/**
 * Emailing an application's candidate about a stage: by their first name, in the language they use,
 * about the job, with the link to where they act on it.
 */

/** An email to a candidate about a stage, by its template, with what only it says. */
export type StageEmail =
	| { template: "assessment-invitation" }
	| { template: "assessment-reminder"; type: ReminderType }
	| { template: "assessment-submission" }
	| { template: "interview-invitation"; kind: InterviewKind }
	| { template: "interview-reminder"; kind: InterviewKind; type: InterviewReminderType };

/** The page each stage's emails link to, by the route's name. */
export type StagePage = "cAssessment" | "cScreeningInterview" | "cTechnicalInterview";

/**
 * Emails the application's candidate. An unknown application, job or company, or a candidate with
 * no name or email, fails without retry. Cloudflare keeps no idempotency keys, so a send retried
 * after a timeout may arrive twice.
 *
 *   { template: "interview-invitation", kind: "screening" }, page "cScreeningInterview", a candidate on English
 *   → their English invitation, linking to https://xhire.net/c/applications/<id>/interview/screening
 */
export async function sendStageEmail({
	applicationId,
	email,
	page,
}: {
	/** The application the email is about, which says who it is to. */
	applicationId: ApplicationId;
	/** The template, with what only it says. */
	email: StageEmail;
	/** The page the email links to. */
	page: StagePage;
}): Promise<void> {
	/** The application, without which nobody can be named. */
	const application = await models.applications.byId(applicationId);
	if (application === null)
		throw ApplicationFailure.nonRetryable(`No application ${applicationId}`, "ApplicationNotFound");

	/** Who the email is to, and what it is about; each must be there to write it. */
	const [job, candidate, recipient] = await Promise.all([
		models.jobs.readJob(application.jobId),
		models.candidates.get(application.userId),
		readContact(application.userId),
	]);
	if (job === null || job.role === null || candidate === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId} has lost its job, its title, or its candidate`,
			"ApplicationIncomplete",
		);
	if (recipient === null || recipient.firstName === null || recipient.email === null)
		throw ApplicationFailure.nonRetryable(
			`The candidate of application ${applicationId} has no name or email`,
			"CandidateUnreachable",
		);

	/** The job's company, which the email names. */
	const company = await models.organizations.read(job.orgId);
	if (company === null)
		throw ApplicationFailure.nonRetryable(
			`The job of application ${applicationId} has lost its company`,
			"ApplicationIncomplete",
		);

	/** The email in their language, with the link to the stage's page. */
	const rendered = await renderEmail({
		...email,
		locale: candidate.locale,
		name: recipient.firstName,
		role: job.role,
		company: company.name,
		link: route(page, { id: applicationId }, { origin: config.app().url }),
	});

	/** Sent last, so a failure above sends nothing. */
	await sendEmail({ to: recipient.email, ...rendered });
}
