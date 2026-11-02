import { ApplicationFailure, Context } from "@temporalio/activity";
import { CloudflareEmail } from "@xhire/api";
import { route, storage } from "@xhire/common";
import { type AssessmentEvaluation, GITHUB_REPOSITORY, type Grading, models } from "@xhire/db/node";
import { type ReminderLine, renderEmail } from "@xhire/email";
import { z } from "zod";

import { withBundle } from "@/activities/assessment/repository";
import { TimeSchema } from "@/activities/github/schema";
import { type Judgement, judge } from "@/activities/screening/judge";
import { budget, type Fileless } from "@/assessment/budget";
import { bundle } from "@/assessment/bundle";
import { DESCRIPTION_CHARACTERS, TITLE_CHARACTERS } from "@/assessment/criteria";
import { chooseFilesToLeaveOut } from "@/assessment/head";
import { cutFile, pack, readable } from "@/assessment/pack";
import { QUESTIONS } from "@/assessment/questions";
import { submissionState } from "@/assessment/state";
import type { Issue, PullRequest, Submission } from "@/assessment/submission";
import { readContact, readOrganizationName } from "@/clients/clerk";
import { rest } from "@/clients/github";
import { getObject, putObject } from "@/clients/r2";
import { config } from "@/config";
import { MAX_ISSUES, MAX_PULL_REQUESTS } from "@/github/criteria";
import type { FileText } from "@/github/repository";
import { listing, treeFacts } from "@/github/tree";
import { readPlanFiles } from "@/interview/technical/source";
import { cut } from "@/screening/job";
import { promptKey } from "@/screening/prompts";

/**
 * The assessment activities, each one step of the application workflow: assigning the assessment
 * and emailing the candidate their invitation, reminders and receipt, in the language they use,
 * marking their submission dormant once the reminders give up, archiving the repository they
 * submit in the bucket, in the application's folder beside its calls, under
 * applications/<application>/assessment/: repo.bundle, issues.json and pulls.json, then reading
 * that archive back, asking Clef about it and saving what it found. For the technical interview,
 * packing its HEAD beside them (head.tar.gz), and reading what Sonnet plans the assessment review from.
 */

/**
 * Assigns the job's assessment to the application (models.assessments.submissions.assign), and gives
 * when it was: the first assignment's, on a retry.
 */
export async function assignAssessment(args: {
	applicationId: string;
	assignedAt: number;
}): Promise<number> {
	const { assignedAt } = await models.assessments.submissions.assign(args);
	return assignedAt;
}

/** Marks the candidate's submission dormant (models.assessments.submissions.markDormant). */
export async function markAssessmentDormant(args: {
	applicationId: string;
	dormantAt: number;
	line: ReminderLine;
}): Promise<void> {
	await models.assessments.submissions.markDormant(args);
}

/**
 * An email about the assessment: the invitation, a reminder on one of its lines, or the receipt
 * of a submission.
 */
export type AssessmentEmail =
	| { template: "assessment-invitation" }
	| { template: "assessment-reminder"; line: ReminderLine }
	| { template: "assessment-submission" };

/**
 * Emails the application's candidate, by their first name and in the language they use, about the
 * job's assessment, with the link to it. An unknown application or job, or a candidate with no
 * name or email, fails without retry. Cloudflare keeps no idempotency keys, so a send retried
 * after a timeout may arrive twice.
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

	/** Who the email is to, and what it is about; each must be there to write it. */
	const [job, candidate, recipient] = await Promise.all([
		models.jobs.byId(application.jobId),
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

	/** The email in their language, with the link to the assessment. */
	const rendered = await renderEmail({
		...email,
		locale: candidate.locale,
		name: recipient.firstName,
		role: job.role,
		company: await readOrganizationName(job.orgId),
		link: route("cAssessment", { id: applicationId }, { origin: config.app().url }),
	});
	await new CloudflareEmail(config.cloudflare()).send({ to: recipient.email, ...rendered });
}

/** A git bundle's content type: binary, read only by git. */
const BUNDLE_TYPE = "application/octet-stream";

/** The issues' and pull requests' content type. */
const JSON_TYPE = "application/json";

/** The content type of a repository's HEAD, packed as a .tar.gz, as scripts/src/lib/archive.ts serves its own. */
const HEAD_TYPE = "application/gzip";

/** The most items GitHub's REST API lists a page. */
const GITHUB_PAGE_SIZE = 100;

/**
 * Issues and pull requests as GitHub's REST API lists them, kept whole: only `pull_request` is
 * read, which marks an issue that is a pull request.
 */
const ItemsSchema = z.array(z.record(z.string(), z.unknown()));

/**
 * Archives the submitted repository whole, every branch and tag, as a git bundle
 * (assessment/bundle.ts). An empty repository has nothing to keep.
 */
export async function archiveRepository(applicationId: string): Promise<void> {
	const { url } = await submitted(applicationId);
	await archiveBundle({ applicationId, url, signal: Context.current().cancellationSignal });
}

/** Archives the repository at `url` as a git bundle, for `archiveRepository` and scripts. */
export async function archiveBundle({
	applicationId,
	url,
	signal,
}: {
	applicationId: string;
	url: string;
	signal?: AbortSignal;
}): Promise<void> {
	const bytes = await bundle(url, signal);
	if (bytes === null) return;
	await putObject({
		key: storage.assessment.bundle(applicationId),
		bytes,
		contentType: BUNDLE_TYPE,
	});
}

/**
 * Archives the submitted repository's issues and pull requests, open and closed, as GitHub's REST
 * API lists them; GitHub lists pull requests among the issues too, so issues.json leaves them out.
 * A repository gone since it was submitted has nothing to keep.
 */
export async function archiveIssues(applicationId: string): Promise<void> {
	const { owner, name } = await submitted(applicationId);
	await archiveItems({ applicationId, owner, name });
}

/** Archives a repository's issues and pull requests, for `archiveIssues` and scripts. */
export async function archiveItems({
	applicationId,
	owner,
	name,
}: {
	applicationId: string;
	owner: string;
	name: string;
}): Promise<void> {
	/** Every issue or pull request, through all of GitHub's pages. */
	const list = (items: "issues" | "pulls") =>
		rest(
			async (github) => ({
				data: await github.paginate(`GET /repos/{owner}/{repo}/${items}`, {
					owner,
					repo: name,
					state: "all",
					per_page: GITHUB_PAGE_SIZE,
				}),
			}),
			ItemsSchema,
		);
	const [issues, pulls] = await Promise.all([list("issues"), list("pulls")]);
	if (issues === null || pulls === null) return;

	/** Each list as a file, pull requests left out of the issues. */
	const encoder = new TextEncoder();
	const json = (items: unknown[]) => encoder.encode(JSON.stringify(items));
	await Promise.all([
		putObject({
			key: storage.assessment.issues(applicationId),
			bytes: json(issues.filter((issue) => issue.pull_request === undefined)),
			contentType: JSON_TYPE,
		}),
		putObject({
			key: storage.assessment.pulls(applicationId),
			bytes: json(pulls),
			contentType: JSON_TYPE,
		}),
	]);
}

/**
 * Packs the archived repository's HEAD as one .tar.gz, for the candidate's call and the agent to
 * download once, before the call (@xhire/common, storage.assessment.head): every file on its default branch, the
 * largest left out when they do not fit (assessment/head.ts). Says whether it did: not when the archive
 * holds no repository, as of one gone private before it was archived. A retry writes the same key.
 */
export async function archiveHead(applicationId: string): Promise<boolean> {
	const key = storage.assessment.bundle(applicationId);
	const signal = Context.current().cancellationSignal;
	const archived = await withBundle({ key, signal }, async (repository) => {
		const bytes = await repository.packHead(chooseFilesToLeaveOut(await repository.tree()));
		await putObject({ key: storage.assessment.head(applicationId), bytes, contentType: HEAD_TYPE });
		return true;
	});
	return archived === true;
}

/**
 * What Sonnet reads of the archived repository to plan the assessment review: its HEAD's readable
 * files, whole (interview/technical/source.ts). Null when the archive holds no repository.
 */
export async function readArchivedPlanFiles(applicationId: string): Promise<FileText[] | null> {
	const key = storage.assessment.bundle(applicationId);
	const signal = Context.current().cancellationSignal;
	return withBundle({ key, signal }, readPlanFiles);
}

/** An archived issue's fields that evaluating reads, of the many GitHub's REST API lists. */
const IssueFieldsSchema = z.object({
	number: z.int(),
	title: z.string(),
	body: z.string().nullable(),
	state: z.enum(["open", "closed"]),
	created_at: TimeSchema,
});

/**
 * An archived issue as Clef reads it, its title cut at TITLE_CHARACTERS and its description at
 * DESCRIPTION_CHARACTERS.
 */
function issue({ title, body, created_at, ...fields }: z.infer<typeof IssueFieldsSchema>): Issue {
	return {
		...fields,
		title: cut(title, TITLE_CHARACTERS),
		body: body === null ? null : cut(body, DESCRIPTION_CHARACTERS),
		createdAt: created_at,
	};
}

/** An archived issue, read as Clef reads it. */
const IssueSchema = IssueFieldsSchema.transform(issue);

/** An archived pull request, read as Clef reads it, merged when GitHub says when it was. */
const PullRequestSchema = IssueFieldsSchema.extend({ merged_at: TimeSchema.nullable() }).transform(
	({ merged_at, ...fields }): PullRequest => ({ ...issue(fields), merged: merged_at !== null }),
);

/**
 * The submission, read from its archive to evaluate: the job's assessment's instructions and
 * rubric; the repository's tree; its latest commits, pull requests and issues, and how many there
 * are; then as many of its files as Clef's window holds once all that is in, each cut, the others
 * never read (assessment/pack.ts). Null when the archive holds no repository, as of one gone
 * private before it was archived. An application with no assessment assigned fails without retry.
 */
export async function readSubmission(applicationId: string): Promise<Submission | null> {
	const grading = await models.assessments.submissions.grading(applicationId);
	if (grading === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId} has no assessment assigned`,
			"AssessmentNotAssigned",
		);
	return readArchive({ applicationId, grading, signal: Context.current().cancellationSignal });
}

/** The submission under `applicationId`'s archive, graded by `grading`; see `readSubmission`. */
export async function readArchive({
	applicationId,
	grading,
	signal,
}: {
	applicationId: string;
	grading: Grading;
	signal?: AbortSignal;
}): Promise<Submission | null> {
	const [pullRequests, issues] = await Promise.all([
		readArchived(storage.assessment.pulls(applicationId), PullRequestSchema),
		readArchived(storage.assessment.issues(applicationId), IssueSchema),
	]);
	const key = storage.assessment.bundle(applicationId);
	return withBundle({ key, signal }, async (repository) => {
		const [entries, commits] = await Promise.all([repository.tree(), repository.history()]);

		/** Everything but its files, which get what this leaves of Clef's window. */
		const fileless: Fileless = {
			...grading,
			paths: listing(entries),
			facts: treeFacts(entries, false),
			commits,
			pullRequests: {
				latest: latest(pullRequests, MAX_PULL_REQUESTS),
				total: pullRequests.length,
				merged: pullRequests.filter(({ merged }) => merged).length,
			},
			issues: {
				latest: latest(issues, MAX_ISSUES),
				total: issues.length,
				closed: issues.filter(({ state }) => state === "closed").length,
			},
		};

		/** As many of its files as that leaves room for, each cut. */
		const packed = pack(readable(entries), budget(fileless));
		const texts = await repository.texts(packed.read);
		return { ...fileless, files: { read: texts.map(cutFile), unread: packed.unread } };
	});
}

/**
 * Asks Clef about the submission in one request (assessment/questions.ts), its text kept under
 * prompts/<application>/assessment.txt.
 */
export async function judgeSubmission({
	applicationId,
	submission,
}: {
	applicationId: string;
	submission: Submission;
}): Promise<Judgement> {
	return judge({
		prompt: promptKey(applicationId, "assessment"),
		state: submissionState(submission),
		questions: QUESTIONS.render(submission),
	});
}

/** Saves what evaluating the submission found, replacing an earlier evaluation. */
export async function saveEvaluation(evaluation: AssessmentEvaluation): Promise<void> {
	await models.assessments.evaluations.save(evaluation);
}

/** The items archived under `key`; none without the file, as of a repository gone first. */
async function readArchived<T>(key: string, schema: z.ZodType<T>): Promise<T[]> {
	const bytes = await getObject(key);
	if (bytes === null) return [];
	return z.array(schema).parse(JSON.parse(new TextDecoder().decode(bytes)));
}

/** The latest `max` items, by when they were opened, newest first. */
function latest<T extends Issue>(items: readonly T[], max: number): T[] {
	return items.toSorted((a, b) => b.createdAt - a.createdAt).slice(0, max);
}

/**
 * The repository the candidate submitted: its address, owner and name. An application with none
 * fails without retry, as archiving before a submission is a bug.
 */
async function submitted(
	applicationId: string,
): Promise<{ url: string; owner: string; name: string }> {
	const submission = await models.assessments.submissions.get(applicationId);
	const url = submission?.repositoryUrl ?? null;

	/** The owner and name in its address: https://github.com/galal/rate-limiter → galal, rate-limiter. */
	const match = url === null ? null : GITHUB_REPOSITORY.exec(url);
	const owner = match?.at(1);
	const name = match?.at(2);
	if (url === null || owner === undefined || name === undefined)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId} has submitted no repository`,
			"NothingSubmitted",
		);
	return { url, owner, name };
}
