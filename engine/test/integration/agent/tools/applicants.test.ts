/**
 * The agent's applicants tools (src/agent/tools/applicants.ts) on a database in memory, with
 * Clerk's API faked at fetch: a job's applicants listed by stage, filtered, searched by name and
 * counted per stage, as the applicants' page reads them, one read in full, and one application
 * read stage by stage, as its page's tabs show it, only inside the session's organisation.
 */
import { session } from "@test/agent";
import { applicant, application, memoryDb } from "@test/db";
import {
	type ApplicationId,
	type LocationId,
	LocationIdSchema,
	msOf,
	newInterviewId,
	newInterviewQuestionId,
	newJobId,
	newNoteId,
	newSectionId,
	type UserId,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { times } from "remeda";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	getApplicant,
	getApplicantAnalysis,
	getApplicantAssessment,
	getApplicantInterview,
	getApplicantOverview,
	listApplicants,
} from "@/agent/tools/applicants";

beforeAll(() => {
	memoryDb();
});

beforeEach(() => {
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

/** How many applicants a page of list-applicants holds. */
const PAGE = 20;

/** No one at any stage: what counts read before any applicant matches. */
const NO_COUNTS = { analysis: 0, screening: 0, assessment: 0, technical: 0 };

/** An applicant to a job, and a session in the job's organisation, in `locale`. */
async function applied(locale: "ar" | "en" = "en") {
	const applicationId = await application({ linkedin: "galal-ahmed" });
	const found = await models.applications.byId(applicationId);
	if (found === null) throw new Error("the application should exist");
	const job = await models.jobs.readJob(found.jobId);
	if (job === null) throw new Error("the job should exist");
	const context = { session: { ...session(locale), orgId: job.orgId }, id: crypto.randomUUID() };
	return { context, jobId: job.id, applicationId, userId: found.userId };
}

/** Cairo, the governorate Maadi, where every test candidate lives, is in. */
async function cairo(): Promise<LocationId> {
	const maadi = await models.locations.find(null, "Maadi");
	if (maadi === null || maadi.parent === null) throw new Error("Maadi should be seeded in Cairo");
	return LocationIdSchema.parse(maadi.parent.id);
}

/**
 * Moves the application on to its screening, its invitation on its way, as the workflow saves it
 * while it writes the interview's plan: screening, inviting, since now.
 */
async function inviting(applicationId: ApplicationId): Promise<void> {
	await models.applications.saveProgress(applicationId, { stage: "screening", state: "inviting" });
}

/** A Clerk user as its API sends them: Galal Ahmed, by this id. */
function galal(userId: UserId) {
	return {
		id: userId,
		first_name: "Galal",
		last_name: "Ahmed",
		primary_email_address_id: "idn_1",
		email_addresses: [{ id: "idn_1", email_address: "galal@example.com" }],
	};
}

/**
 * Clerk answering with these users, by their ids: a fresh response every request, as a body is
 * read once, and every search finding `found` (no one unless given).
 */
function clerkKnows(userIds: readonly UserId[], found: readonly UserId[] = []) {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
		if (String(url).includes("query=")) return Response.json(found.map((id) => ({ id })));
		return Response.json(userIds.map(galal));
	});
}

/** The application ids a listing holds, in its order. */
function idsOf(listed: { applicants: readonly { applicationId: ApplicationId }[] }) {
	return listed.applicants.map((one) => one.applicationId);
}

describe("list-applicants", () => {
	it("lists a job's applicants with their names, how far each got, and how many at each stage", async () => {
		const { context, jobId, applicationId, userId } = await applied();
		const fetch = clerkKnows([userId]);

		const { output: listed } = await listApplicants.run(context, {
			jobId,
			stage: null,
			filters: { stages: [], statuses: [], places: [], experience: [], salary: [] },
			sort: "newest",
		});

		expect(listed).toEqual({
			total: 1,
			counts: { ...NO_COUNTS, analysis: 1 },
			places: [{ id: await cairo(), name: "Cairo" }],
			next: null,
			applicants: [
				{
					applicationId,
					name: "Galal Ahmed",
					email: "galal@example.com",
					location: expect.stringContaining("Maadi"),
					experienceYears: 5,
					salary: { min: 20_000, max: 30_000 },
					appliedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
					stage: "analysis",
					state: "reading",
					since: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
				},
			],
		});
		/** Read as it came in, the CV not yet analysed: at it since applying. */
		const only = listed.applicants.at(0);
		expect(only?.since).toBe(only?.appliedAt);
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toContain(`user_id=${userId}`);
		expect(init).toMatchObject({ headers: { authorization: "Bearer sk_test" } });
	});

	it("tells when an applicant reached their stage, as an ISO time", async () => {
		const { context, jobId, applicationId } = await applied();
		const before = Date.now();
		await inviting(applicationId);
		clerkKnows([]);

		const { output: listed } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, stage: "screening" }),
		);

		expect(listed.applicants.at(0)).toMatchObject({
			applicationId,
			stage: "screening",
			state: "inviting",
		});
		const since = Date.parse(String(listed.applicants.at(0)?.since));
		expect(since).toBeGreaterThanOrEqual(before);
		expect(listed.counts).toEqual({ ...NO_COUNTS, screening: 1 });
	});

	it("names no one Clerk no longer has, and refuses another organisation's job", async () => {
		const { context, jobId } = await applied();
		clerkKnows([]);

		const { output: listed } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, sort: "experience" }),
		);

		expect(listed.applicants.at(0)).toMatchObject({ name: null, email: null });
		expect(listed.next).toBeNull();
		await expect(
			listApplicants.run(
				{ session: session(), id: crypto.randomUUID() },
				listApplicants.input.parse({ jobId }),
			),
		).rejects.toThrow("No such job");
	});

	it("reads one stage's applicants alone, its count the total, the others still counted", async () => {
		const { context, jobId } = await applied();
		clerkKnows([]);

		const { output: screening } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, stage: "screening" }),
		);

		expect(screening).toMatchObject({
			total: 0,
			counts: { ...NO_COUNTS, analysis: 1 },
			applicants: [],
		});
	});

	it("narrows the applicants by the page's filters, counting only those they keep", async () => {
		const { context, jobId, applicationId } = await applied();
		clerkKnows([]);

		/** The listing with these filters; the rest left open. */
		const filtered = async (filters: object) =>
			(await listApplicants.run(context, listApplicants.input.parse({ jobId, filters }))).output;

		const kept = await filtered({
			stages: ["analysis"],
			places: [await cairo()],
			experience: ["3-5"],
			salary: ["20k-30k"],
		});
		const fewer = await filtered({ experience: ["0-2"] });
		const later = await filtered({ stages: ["technical"] });

		expect(idsOf(kept)).toEqual([applicationId]);
		expect(kept.counts).toEqual({ ...NO_COUNTS, analysis: 1 });
		expect(fewer).toMatchObject({ total: 0, counts: NO_COUNTS, applicants: [] });
		expect(later).toMatchObject({ total: 0, applicants: [] });
	});

	it("finds applicants by name, through Clerk's search, and none when it finds no one", async () => {
		const { context, jobId, applicationId, userId } = await applied();
		const other = await applicant(jobId);
		const fetch = clerkKnows([userId], [userId]);

		const { output: found } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, query: " Galal " }),
		);

		expect(idsOf(found)).toEqual([applicationId]);
		expect(idsOf(found)).not.toContain(other);
		expect(found.total).toBe(1);
		const [url] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toBe("https://api.clerk.com/v1/users?query=Galal&limit=500&offset=0");

		clerkKnows([]);
		const { output: nobody } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, query: "Omar" }),
		);
		expect(nobody).toMatchObject({ total: 0, counts: NO_COUNTS, applicants: [] });
	});

	it("reads on from the cursor a page gave, in the same sort", async () => {
		const { context, jobId } = await applied();
		const others = await Promise.all(times(PAGE, () => applicant(jobId)));
		clerkKnows([]);

		const { output: first } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, sort: "salary" }),
		);
		if (first.next === null) throw new Error("a page and one more should take two pages");
		const { output: second } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, sort: "salary", after: first.next }),
		);

		expect(first.applicants).toHaveLength(PAGE);
		expect(first.total).toBe(others.length + 1);
		expect(second.applicants).toHaveLength(1);
		expect(second.next).toBeNull();
		expect(idsOf(first)).not.toContain(second.applicants.at(0)?.applicationId);
	});

	it("names the places in the session's language", async () => {
		const { context, jobId } = await applied("ar");
		clerkKnows([]);

		const { output: listed } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId }),
		);

		expect(listed.places).toEqual([{ id: await cairo(), name: "القاهرة" }]);
	});
});

describe("get-applicant", () => {
	it("reads one applicant in full, their links and skills too", async () => {
		const { context, jobId, applicationId, userId } = await applied("ar");
		clerkKnows([userId]);

		const { output: applicant } = await getApplicant.run(context, { jobId, applicationId });

		expect(applicant).toMatchObject({
			applicationId,
			name: "Galal Ahmed",
			phone: "+201001234567",
			linkedin: "galal-ahmed",
			github: null,
			skills: [],
		});
		expect(applicant.location).toContain("المعادي");
	});

	it("refuses an applicant to another job", async () => {
		const { context, applicationId } = await applied();

		await expect(getApplicant.run(context, { jobId: newJobId(), applicationId })).rejects.toThrow(
			"No such applicant",
		);
	});
});

/** Nov 29, 2026, 09:00 UTC, in ms since the epoch, and as an ISO string. */
const NOV_29 = Date.UTC(2026, 10, 29, 9);
const NOV_29_ISO = "2026-11-29T09:00:00.000Z";

/** How long an invitation is open in these tests: a week, in ms. */
const WEEK_MS = msOf("7d");

/** A summary of the application's `subject`, written in English and Arabic. */
async function summarized(
	applicationId: ApplicationId,
	subject: "cv" | "screening" | "assessment",
	en: string,
): Promise<void> {
	await models.summaries.save({
		applicationId,
		subject,
		version: 1,
		textByLocale: { en, ar: `(${en}, in Arabic)` },
		createdAt: NOV_29,
	});
}

/** The application's CV read, Clef sure of their seniority, and its summary written. */
async function analysed(applicationId: ApplicationId): Promise<void> {
	await models.analyses.save({
		applicationId,
		version: 1,
		createdAt: NOV_29,
		source: "cv",
		report: { skipped: null, answers: { seniority: { senior: 0.8, mid: 0.2 } }, prompt: null },
	});
	await models.applications.saveProgress(applicationId, { stage: "analysis", state: "analyzed" });
	await summarized(applicationId, "cv", "Built two APIs.");
}

/**
 * The application's screening interview: one question, done; a note about it; Clef finding
 * concrete experience; and its summary written.
 */
async function screened(applicationId: ApplicationId): Promise<void> {
	const id = newInterviewId();
	const questionId = newInterviewQuestionId();
	await models.interviews.invite({
		id,
		applicationId,
		kind: "screening",
		plan: `applications/${applicationId}/interviews/screening/plan.json`,
		invitedAt: NOV_29,
		expiresAt: NOV_29 + WEEK_MS,
		sections: [
			{
				id: newSectionId(),
				name: "resume-walkthrough",
				position: 0,
				questions: [
					{
						id: questionId,
						position: 0,
						question: "Walk me through the refunds rewrite.",
						priority: "must",
						minutes: 3,
						followUps: [],
						listenFor: ["Their own part in it."],
						code: null,
						truth: null,
					},
				],
			},
		],
	});
	await models.interviews.addNote({
		id: newNoteId(),
		interviewId: id,
		questionId,
		text: "Vague on on-call.",
		createdAt: NOV_29,
	});
	await models.interviews.saveEvaluation({
		interviewId: id,
		version: 1,
		report: {
			skipped: null,
			summary: {
				reason: "covered",
				must: { done: 1, total: 1 },
				talkedMs: 0,
				transcripts: { read: 1, lost: 0 },
			},
			answers: { experience: { concrete: 0.7, general: 0.3 } },
			prompt: null,
		},
		createdAt: NOV_29,
	});
	await models.applications.saveProgress(applicationId, { stage: "screening", state: "invited" });
	await summarized(applicationId, "screening", "Explains the rewrite in numbers.");
}

/**
 * The application's assessment: assigned, opened and submitted on NOV_29, evaluated with its check
 * likeliest met and a committed .env, and its summary written.
 */
async function assessed(applicationId: ApplicationId): Promise<void> {
	const submissions = models.assessments.submissions;
	await submissions.assign({ applicationId, assignedAt: NOV_29 });
	await submissions.open({ applicationId, openedAt: NOV_29 });
	await submissions.submit({
		applicationId,
		repositoryUrl: "https://github.com/galal/rate-limiter",
		submittedAt: NOV_29,
	});
	await models.assessments.evaluations.save({
		applicationId,
		version: 1,
		report: {
			skipped: null,
			rubric: ["Limits each client to 10 requests a second."],
			summary: {
				tree: {
					files: 3,
					sourceFiles: 1,
					testFiles: 1,
					docsFiles: 1,
					ci: [],
					secrets: [".env"],
					dependencyUpdates: false,
					securityPolicy: false,
					truncated: false,
				},
				files: { read: 3, unread: 0 },
				commits: { total: 2, conventional: { level: "too-few", commits: 2, conventional: 2 } },
				pullRequests: { total: 0, merged: 0 },
				issues: { total: 0, closed: 0 },
			},
			answers: { "rubric-1": { met: 0.9, "not-met": 0.1 } },
			prompt: null,
		},
		createdAt: NOV_29,
	});
	await models.applications.saveProgress(applicationId, {
		stage: "assessment",
		state: "evaluated",
	});
	await summarized(applicationId, "assessment", "Covers every check.");
}

describe("get-applicant-overview", () => {
	it("reads each stage's state, date, facts and summary in the session's language, and the flags", async () => {
		const { context, jobId, applicationId } = await applied();
		await analysed(applicationId);
		await screened(applicationId);
		await assessed(applicationId);

		const { output } = await getApplicantOverview.run(context, { jobId, applicationId });

		expect(output).toMatchObject({ stage: "assessment", state: "evaluated" });
		expect(output.stages).toEqual([
			{
				stage: "analysis",
				state: "analyzed",
				at: NOV_29_ISO,
				facts: [{ kind: "seniority", level: "senior" }],
				summary: { cv: "Built two APIs.", linkedin: null, github: null },
			},
			{
				stage: "screening",
				state: "invited",
				at: NOV_29_ISO,
				facts: [],
				summary: "Explains the rewrite in numbers.",
			},
			{
				stage: "assessment",
				state: "evaluated",
				at: NOV_29_ISO,
				facts: [
					{ kind: "title", title: "API rate limiter" },
					{ kind: "checks", met: 1, total: 1 },
				],
				summary: "Covers every check.",
			},
			{ stage: "technical", state: null, at: null, facts: [], summary: null },
		]);
		expect(output.flags).toEqual([
			{
				kind: "committed-secret",
				details: { path: ".env" },
				found: { tab: "assessment", view: "code" },
			},
		]);
	});

	it("reads the summaries in Arabic for an Arabic session", async () => {
		const { context, jobId, applicationId } = await applied("ar");
		await analysed(applicationId);

		const { output } = await getApplicantOverview.run(context, { jobId, applicationId });

		expect(output.stages.at(0)?.summary).toEqual({
			cv: "(Built two APIs., in Arabic)",
			linkedin: null,
			github: null,
		});
	});

	it("refuses an applicant to another job", async () => {
		const { context, applicationId } = await applied();

		await expect(
			getApplicantOverview.run(context, { jobId: newJobId(), applicationId }),
		).rejects.toThrow("No such applicant");
	});
});

describe("get-applicant-analysis", () => {
	it("reads what each source showed, Clef's likeliest answers and the summaries", async () => {
		const { context, jobId, applicationId } = await applied();
		await analysed(applicationId);

		const { output } = await getApplicantAnalysis.run(context, { jobId, applicationId });

		expect(output).toEqual({
			state: "analyzed",
			cv: {
				skipped: null,
				summary: "Built two APIs.",
				answerByQuestion: { seniority: { option: "senior", probability: 0.8 } },
			},
			linkedin: null,
			github: null,
		});
	});

	it("refuses an applicant to another organisation's job", async () => {
		const { context, jobId, applicationId } = await applied();
		/** The same recruiter's call, from a session in an organisation of its own. */
		const elsewhere = { ...context, session: session() };

		await expect(getApplicantAnalysis.run(elsewhere, { jobId, applicationId })).rejects.toThrow(
			"No such applicant",
		);
	});
});

describe("get-applicant-interview", () => {
	it("reads the screening interview's questions, notes, summary and what Clef found", async () => {
		const { context, jobId, applicationId } = await applied();
		await screened(applicationId);

		const { output } = await getApplicantInterview.run(context, {
			jobId,
			applicationId,
			kind: "screening",
		});

		expect(output).toMatchObject({
			state: "invited",
			interview: {
				invitedAt: NOV_29_ISO,
				startedAt: null,
				talked: { seconds: 0 },
				summary: "Explains the rewrite in numbers.",
				sections: [
					{
						name: "resume-walkthrough",
						questions: [{ question: "Walk me through the refunds rewrite.", status: "pending" }],
					},
				],
				notes: [
					{
						text: "Vague on on-call.",
						at: NOV_29_ISO,
						question: "Walk me through the refunds rewrite.",
					},
				],
				findings: { experience: { option: "concrete", probability: 0.7 } },
				coding: null,
			},
		});
	});

	it("has no technical interview before the invitation", async () => {
		const { context, jobId, applicationId } = await applied();

		const { output } = await getApplicantInterview.run(context, {
			jobId,
			applicationId,
			kind: "technical",
		});

		expect(output).toEqual({ state: null, interview: null });
	});
});

describe("get-applicant-assessment", () => {
	it("reads the submission, its checks, how it is built, its secrets and summary", async () => {
		const { context, jobId, applicationId } = await applied();
		await assessed(applicationId);

		const { output } = await getApplicantAssessment.run(context, { jobId, applicationId });

		expect(output).toMatchObject({
			state: "evaluated",
			assessment: {
				title: "API rate limiter",
				assignedAt: NOV_29_ISO,
				submittedAt: NOV_29_ISO,
				repository: "https://github.com/galal/rate-limiter",
				summary: "Covers every check.",
				evaluation: {
					skipped: null,
					checks: [
						{
							text: "Limits each client to 10 requests a second.",
							answer: { option: "met", probability: 0.9 },
						},
					],
					met: 1,
					secrets: [".env"],
				},
			},
		});
	});

	it("has no assessment before it is assigned", async () => {
		const { context, jobId, applicationId } = await applied();

		const { output } = await getApplicantAssessment.run(context, { jobId, applicationId });

		expect(output).toEqual({ state: null, assessment: null });
	});
});
