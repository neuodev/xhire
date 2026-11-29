/**
 * The MCP applicant tools (src/mcp/tools/applicants.ts), called as a client calls them, through
 * a real MCP server (test/mcp.ts), on D1 in memory (test/db.ts), with Clerk faked: a job's
 * applicants listed by stage, filtered, searched by name and counted per stage, as the
 * applicants' page reads them, and one read in full, only inside the recruiter's organization.
 */
import { applicant, cairo, inviting, memoryDb, newJob, newUserId } from "@test/db";
import { type Answer, connect } from "@test/mcp";
import { newApplicationId, newJobId, type OrgId, type UserId } from "@xhire/common";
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
