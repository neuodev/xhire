/**
 * The agent's applicants tools (src/agent/tools/applicants.ts) on a database in memory, with
 * Clerk's API faked at fetch: a job's applicants listed by stage, filtered, searched by name and
 * counted per stage, as the applicants' page reads them, and one read in full.
 */
import { session } from "@test/agent";
import { applicant, application, memoryDb } from "@test/db";
import {
	type ApplicationId,
	egp,
	type LocationId,
	LocationIdSchema,
	newJobId,
	newTransactionId,
	type OrgId,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { times } from "remeda";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { getApplicant, listApplicants } from "@/agent/tools/applicants";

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

/** The admin who grants the organisation its credit. */
const ADMIN = UserIdSchema.parse("user_2Zadmin");

/** Credit enough for every stage, for the application's organisation. */
const CREDIT = egp(10_000).units;

/**
 * Moves the application on to its screening, its invitation on its way: the organisation given
 * credit, its CV's analysis charged and settled, and its screening's charge held, with no
 * interview yet, as the workflow leaves it while it writes the interview's plan.
 */
async function inviting(orgId: OrgId, applicationId: ApplicationId): Promise<void> {
	await models.transactions.grant({ orgId, actorId: ADMIN, amount: CREDIT, note: "Pilot" });
	const analysis = await models.transactions.hold({
		id: newTransactionId(),
		applicationId,
		stage: "analysis",
	});
	if (analysis === null) throw new Error("the analysis should be held");
	await models.transactions.settle(analysis.id);
	const screening = await models.transactions.hold({
		id: newTransactionId(),
		applicationId,
		stage: "screening",
	});
	if (screening === null) throw new Error("the screening should be held");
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

	it("tells no time for an applicant waiting on their screening's invitation", async () => {
		const { context, jobId, applicationId } = await applied();
		await inviting(context.session.orgId, applicationId);
		clerkKnows([]);

		const { output: listed } = await listApplicants.run(
			context,
			listApplicants.input.parse({ jobId, stage: "screening" }),
		);

		expect(listed.applicants.at(0)).toMatchObject({
			applicationId,
			stage: "screening",
			state: "inviting",
			since: null,
		});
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
