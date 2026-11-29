/**
 * The MCP applicant tools (src/mcp/tools/applicants.ts), called as a client calls them, through
 * a real MCP server (test/mcp.ts), on D1 in memory (test/db.ts), with Clerk faked: a job's
 * applicants listed by stage, filtered, searched by name and counted per stage, as the
 * applicants' page reads them, one read in full, and one application read stage by stage through
 * the page's loaders, only inside the recruiter's organization.
 */
import { applicant, assessing, cairo, inviting, memoryDb, newJob, newUserId } from "@test/db";
import { type Answer, connect } from "@test/mcp";
import {
	type ApplicationId,
	msOf,
	newApplicationId,
	newInterviewId,
	newInterviewQuestionId,
	newJobId,
	newNoteId,
	newSectionId,
	type OrgId,
	type UserId,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { times } from "remeda";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { applicantTools } from "@/mcp/tools/applicants";

/** Clerk's backend client, faked: the users and memberships each test gives it. */
const clerk = vi.hoisted(() => ({
	users: { getUserList: vi.fn(), getOrganizationMembershipList: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@clerk/nextjs/server", () => ({ clerkClient: async () => clerk }));

beforeAll(() => {
	memoryDb();
});

afterEach(() => {
	vi.resetAllMocks();
});

/** How many applicants a page of list-applicants holds. */
const PAGE = 20;

/** No one at any stage: what counts read before any applicant matches. */
const NO_COUNTS = { analysis: 0, screening: 0, assessment: 0, technical: 0 };

/** The recruiter calling, the same in every test, each in organizations of their own. */
const RECRUITER = newUserId();

/** A page of list-applicants, read for what the tests check. */
const ListedSchema = z.looseObject({
	total: z.number(),
	counts: z.record(z.string(), z.number()),
	next: z.string().nullable(),
	applicants: z.array(z.looseObject({ applicationId: z.string(), name: z.string().nullable() })),
});

/** The JSON a call answered with; a failed call fails the test. */
function jsonOf(answer: Answer): unknown {
	if (answer.failed) throw new Error(`the call failed: ${answer.text}`);
	return JSON.parse(answer.text);
}

/** The recruiter a member of these organizations, as Clerk lists their memberships. */
function memberOf(orgIds: readonly OrgId[]) {
	clerk.users.getOrganizationMembershipList.mockResolvedValue({
		data: orgIds.map((id) => ({ organization: { id, name: "Acme" }, role: "org:admin" })),
	});
}

/**
 * Clerk knowing these people, all named Galal Ahmed, and its search finding `found` (no one
 * unless given).
 */
function clerkKnows(userIds: readonly UserId[], found: readonly UserId[] = []) {
	clerk.users.getUserList.mockImplementation(
		async (params: { userId?: string[]; query?: string }) => {
			if (params.query !== undefined) return { data: found.map((id) => ({ id })) };
			const asked = params.userId ?? [];
			return {
				data: userIds
					.filter((id) => asked.includes(id))
					.map((id) => ({
						id,
						firstName: "Galal",
						lastName: "Ahmed",
						primaryEmailAddress: { emailAddress: "galal@example.com" },
						imageUrl: "https://img.clerk.com/galal",
					})),
			};
		},
	);
}

/** A job of the recruiter's only organization, with one applicant, and the tools to call. */
async function applied() {
	const job = await newJob();
	const first = await applicant(job.jobId);
	memberOf([job.orgId]);
	const call = await connect(applicantTools(RECRUITER));
	return { ...job, first, call };
}

/** list-applicants' page for these arguments, on the job. */
async function list(
	call: Awaited<ReturnType<typeof connect>>,
	args: Record<string, unknown>,
): Promise<z.infer<typeof ListedSchema>> {
	return ListedSchema.parse(jsonOf(await call("list-applicants", args)));
}

/** The application ids a page holds, in its order. */
function idsOf(page: z.infer<typeof ListedSchema>) {
	return page.applicants.map((one) => one.applicationId);
}

describe("list-applicants", () => {
	it("lists a job's applicants with their names, how far each got, and how many at each stage", async () => {
		const { jobId, first, call } = await applied();
		clerkKnows([first.userId]);

		const listed = jsonOf(await call("list-applicants", { jobId }));

		expect(listed).toEqual({
			total: 1,
			counts: { ...NO_COUNTS, analysis: 1 },
			places: [{ id: await cairo(), name: "Cairo" }],
			next: null,
			applicants: [
				{
					applicationId: first.id,
					name: "Galal Ahmed",
					email: "galal@example.com",
					location: "Maadi, Cairo",
					experienceYears: 5,
					salary: { min: 20_000, max: 30_000 },
					appliedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
					stage: "analysis",
					state: "reading",
					since: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
				},
			],
		});
	});

	it("tells when an applicant reached their stage, as an ISO time", async () => {
		const { jobId, first, call } = await applied();
		const before = Date.now();
		await inviting(first.id);
		clerkKnows([]);

		const listed = await list(call, { jobId, stage: "screening" });

		expect(listed).toMatchObject({
			counts: { ...NO_COUNTS, screening: 1 },
			applicants: [{ applicationId: first.id, stage: "screening", state: "inviting" }],
		});
		const since = Date.parse(String(listed.applicants.at(0)?.since));
		expect(since).toBeGreaterThanOrEqual(before);
	});

	it("names no one Clerk no longer has", async () => {
		const { jobId, call } = await applied();
		clerkKnows([]);

		const listed = await list(call, { jobId, sort: "experience" });

		expect(listed.applicants.at(0)?.name).toBeNull();
	});

	it("reads one stage's applicants alone, its count the total, the others still counted", async () => {
		const { jobId, call } = await applied();
		clerkKnows([]);

		const screening = await list(call, { jobId, stage: "screening" });

		expect(screening).toMatchObject({
			total: 0,
			counts: { ...NO_COUNTS, analysis: 1 },
			applicants: [],
		});
	});

	it("narrows the applicants by the page's filters, counting only those they keep", async () => {
		const { jobId, first, call } = await applied();
		clerkKnows([]);

		const kept = await list(call, {
			jobId,
			filters: {
				stages: ["analysis"],
				places: [await cairo()],
				experience: ["3-5"],
				salary: ["20k-30k"],
			},
		});
		const fewer = await list(call, { jobId, filters: { experience: ["0-2"] } });

		expect(idsOf(kept)).toEqual([first.id]);
		expect(kept.counts).toEqual({ ...NO_COUNTS, analysis: 1 });
		expect(fewer).toMatchObject({ total: 0, counts: NO_COUNTS, applicants: [] });
	});

	it("finds applicants by name, through Clerk's search, and none when it finds no one", async () => {
		const { jobId, first, call } = await applied();
		await applicant(jobId);
		clerkKnows([first.userId], [first.userId]);

		const found = await list(call, { jobId, query: " Galal " });

		expect(idsOf(found)).toEqual([first.id]);
		expect(found.total).toBe(1);
		expect(clerk.users.getUserList).toHaveBeenCalledWith({ query: "Galal", limit: 500, offset: 0 });

		clerkKnows([]);
		const nobody = await list(call, { jobId, query: "Omar" });
		expect(nobody).toMatchObject({ total: 0, counts: NO_COUNTS, applicants: [] });
	});

	it("reads on from the cursor a page gave, in the same sort", async () => {
		const { jobId, call } = await applied();
		await Promise.all(times(PAGE, () => applicant(jobId)));
		clerkKnows([]);

		const first = await list(call, { jobId, sort: "salary" });
		const second = await list(call, { jobId, sort: "salary", after: first.next });

		expect(first.applicants).toHaveLength(PAGE);
		expect(first.total).toBe(PAGE + 1);
		expect(second.applicants).toHaveLength(1);
		expect(second.next).toBeNull();
		expect(idsOf(first)).not.toContain(second.applicants.at(0)?.applicationId);
	});

	it("refuses a job of another organization", async () => {
		const { call } = await applied();
		const other = await newJob();

		const answer = await call("list-applicants", { jobId: other.jobId });

		expect(answer).toEqual({ failed: true, text: expect.stringContaining("No such job") });
	});

	it("acts in the organization named, for a recruiter in several", async () => {
		const { orgId, jobId, first } = await applied();
		const other = await newJob();
		memberOf([other.orgId, orgId]);
		clerkKnows([]);
		const call = await connect(applicantTools(RECRUITER));

		const listed = await list(call, { jobId, organizationId: orgId });
		const unnamed = await call("list-applicants", { jobId });

		expect(idsOf(listed)).toEqual([first.id]);
		expect(unnamed).toEqual({ failed: true, text: expect.stringContaining("several") });
	});
});

describe("get-applicant", () => {
	it("reads one applicant in full, their links and skills too", async () => {
		const { jobId, first, call } = await applied();
		clerkKnows([first.userId]);

		const read = jsonOf(await call("get-applicant", { jobId, applicationId: first.id }));

		expect(read).toEqual({
			applicationId: first.id,
			name: "Galal Ahmed",
			email: "galal@example.com",
			location: "Maadi, Cairo",
			experienceYears: 5,
			salary: { min: 20_000, max: 30_000 },
			appliedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
			phone: "+201001234567",
			github: null,
			linkedin: "galal-ahmed",
			portfolio: null,
			skills: ["React"],
		});
	});

	it("refuses an applicant to another job, or no one's", async () => {
		const { first, jobId, call } = await applied();

		const elsewhere = await call("get-applicant", { jobId: newJobId(), applicationId: first.id });
		const unknown = await call("get-applicant", { jobId, applicationId: newApplicationId() });

		expect(elsewhere).toEqual({ failed: true, text: expect.stringContaining("No such applicant") });
		expect(unknown).toEqual({ failed: true, text: expect.stringContaining("No such applicant") });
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
 * The application's screening interview: one question, a note about it, Clef finding concrete
 * experience, and its summary written.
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
			rubric: ["Returns 429 once a client goes over its limit."],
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

/** The JSON a get-applicant-… tool answered these arguments with; a failed call fails the test. */
async function read(
	call: Awaited<ReturnType<typeof connect>>,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	return jsonOf(await call(tool, args));
}

describe("get-applicant-overview", () => {
	it("reads each stage's state, date, facts and summary, in English unless asked, and the flags", async () => {
		const { orgId, jobId, first, call } = await applied();
		await assessing({ orgId, jobId });
		await analysed(first.id);
		await screened(first.id);
		await assessed(first.id);

		const overview = await read(call, "get-applicant-overview", {
			jobId,
			applicationId: first.id,
		});

		expect(overview).toEqual({
			stage: "assessment",
			state: "evaluated",
			since: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
			stages: [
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
			],
			flags: [
				{
					kind: "committed-secret",
					details: { path: ".env" },
					found: { tab: "assessment", view: "code" },
				},
			],
		});
	});

	it("reads the summaries in Arabic when asked", async () => {
		const { jobId, first, call } = await applied();
		await analysed(first.id);

		const overview = z
			.looseObject({ stages: z.array(z.looseObject({ summary: z.unknown() })) })
			.parse(
				await read(call, "get-applicant-overview", {
					jobId,
					applicationId: first.id,
					locale: "ar",
				}),
			);

		expect(overview.stages.at(0)?.summary).toEqual({
			cv: "(Built two APIs., in Arabic)",
			linkedin: null,
			github: null,
		});
	});

	it("refuses an applicant to another job, or no one's", async () => {
		const { first, jobId, call } = await applied();

		const elsewhere = await call("get-applicant-overview", {
			jobId: newJobId(),
			applicationId: first.id,
		});
		const unknown = await call("get-applicant-overview", {
			jobId,
			applicationId: newApplicationId(),
		});

		expect(elsewhere).toEqual({ failed: true, text: expect.stringContaining("No such applicant") });
		expect(unknown).toEqual({ failed: true, text: expect.stringContaining("No such applicant") });
	});
});

describe("get-applicant-analysis", () => {
	it("reads what each source showed, Clef's likeliest answers and the summaries", async () => {
		const { jobId, first, call } = await applied();
		await analysed(first.id);

		const analysis = await read(call, "get-applicant-analysis", {
			jobId,
			applicationId: first.id,
		});

		expect(analysis).toEqual({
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
});

describe("get-applicant-interview", () => {
	it("reads the screening interview's questions, notes, summary and what Clef found", async () => {
		const { jobId, first, call } = await applied();
		await screened(first.id);

		const interview = await read(call, "get-applicant-interview", {
			jobId,
			applicationId: first.id,
			kind: "screening",
		});

		expect(interview).toMatchObject({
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
		const { jobId, first, call } = await applied();

		const interview = await read(call, "get-applicant-interview", {
			jobId,
			applicationId: first.id,
			kind: "technical",
		});

		expect(interview).toEqual({ state: null, interview: null });
	});
});

describe("get-applicant-assessment", () => {
	it("reads the submission, its checks, its secrets and summary", async () => {
		const { orgId, jobId, first, call } = await applied();
		await assessing({ orgId, jobId });
		await assessed(first.id);

		const assessment = await read(call, "get-applicant-assessment", {
			jobId,
			applicationId: first.id,
		});

		expect(assessment).toMatchObject({
			state: "evaluated",
			assessment: {
				title: "API rate limiter",
				assignedAt: NOV_29_ISO,
				submittedAt: NOV_29_ISO,
				repository: "https://github.com/galal/rate-limiter",
				summary: "Covers every check.",
				evaluation: {
					checks: [
						{
							text: "Returns 429 once a client goes over its limit.",
							answer: { option: "met", probability: 0.9 },
						},
					],
					met: 1,
					secrets: [".env"],
				},
			},
		});
	});

	it("has no assessment for a job with none", async () => {
		const { jobId, first, call } = await applied();

		const assessment = await read(call, "get-applicant-assessment", {
			jobId,
			applicationId: first.id,
		});

		expect(assessment).toEqual({ state: null, assessment: null });
	});
});
