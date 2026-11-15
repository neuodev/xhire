import { newSha256, newWord } from "@test/fixtures";
import { application, candidate, job, type Profile } from "@test/seed";
import {
	type ApplicationId,
	egp,
	type InterviewId,
	type JobId,
	newApplicationId,
	newInterviewId,
	newLocationId,
	newOrgId,
	newTransactionId,
	type OrgId,
	STAGES,
	type Stage,
	type UserId,
} from "@xhire/common";
import { sql } from "kysely";
import { describe, expect, it, vi } from "vitest";
import { CursorError } from "@/cursor";
import { db } from "@/db";
import { Applications } from "@/models/applications";
import { Submissions } from "@/models/assessments/submissions";
import { Cvs } from "@/models/cvs";
import { Interviews } from "@/models/interviews";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";
import { Transactions } from "@/models/transactions";
import {
	type Applicant,
	type ApplicantFilters,
	type ApplicantSort,
	MAX_MONTHLY_SALARY,
	NO_APPLICANT_FILTERS,
	type Salary,
} from "@/schemas/applications";
import { byStage } from "@/schemas/budgets";
import type {
	InterviewEvaluation,
	InterviewReport,
	ScreeningSkipReason,
	TechnicalSummary,
} from "@/schemas/interviews";
import type { Page } from "@/schemas/page";

/** An application no row holds. */
const UNKNOWN_APPLICATION = newApplicationId();

/** An id that is no UUID, as an untyped caller could send it. */
const MALFORMED_APPLICATION = JSON.parse('"nope"');

/** The salary these tests apply with, unless they say otherwise. */
const salary: Salary = { salaryMin: 20000, salaryMax: 30000 };

/** The model under test. */
const applications = new Applications();
/** The models the tests seed around it. */
const submissions = new Submissions();
/** See submissions. */
const cvs = new Cvs();
/** See submissions. */
const jobs = new Jobs();
/** See submissions. */
const skills = new Skills();
/** See submissions. */
const interviews = new Interviews();
/** See submissions. */
const transactions = new Transactions();
/** See submissions. */
const locations = new Locations();

describe("Applications.apply", () => {
	it("applies the candidate to an open job with one of their CVs", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());

		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });

		expect(applied).toMatchObject({ userId, jobId: open.id, cvId: cv.id, ...salary });
		expect(await applications.get(userId, open.id)).toEqual(applied);
	});

	it("saves the salary range asked for, in EGP a month", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());

		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });

		expect(applied).toMatchObject({ salaryMin: 20000, salaryMax: 30000 });
		expect(await applications.get(userId, open.id)).toMatchObject(salary);
	});

	it("takes one figure: a minimum equal to the maximum", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const exact = { salaryMin: 25000, salaryMax: 25000 };

		expect(
			await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary: exact }),
		).toMatchObject(exact);
	});

	it("refuses a maximum below the minimum, and applies nothing", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const backwards = { salaryMin: 30000, salaryMax: 20000 };

		await expect(
			applications.apply({ userId, jobId: open.id, cvId: cv.id, salary: backwards }),
		).rejects.toThrow("salaryMax must be at least salaryMin");
		expect(await applications.get(userId, open.id)).toBeNull();
	});

	it("refuses zero, a fraction of a pound, and more than the limit", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const apply = (range: Salary) =>
			applications.apply({ userId, jobId: open.id, cvId: cv.id, salary: range });

		await expect(apply({ salaryMin: 0, salaryMax: 30000 })).rejects.toThrow();
		await expect(apply({ salaryMin: 20000, salaryMax: MAX_MONTHLY_SALARY + 1 })).rejects.toThrow();
		await expect(apply({ salaryMin: 20000.5, salaryMax: 30000 })).rejects.toThrow();
		expect(await applications.get(userId, open.id)).toBeNull();
	});

	it("starts its progress at the analysis, and keeps it when applying again", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const first = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
		expect(first).toMatchObject({ stage: "analysis", state: "reading", since: first.createdAt });
		await applications.saveProgress(first.id, { stage: "analysis", state: "analyzed" });

		expect(await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary })).toMatchObject(
			{ id: first.id, state: "analyzed" },
		);
	});

	it("keeps the first application, its CV and its salary, when applying again", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const first = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
		const other = await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Galal - Frontend.pdf", size: 1000, sha256: newSha256() },
		});
		if (other === null) throw new Error("a new file should be added");

		const again = await applications.apply({
			userId,
			jobId: open.id,
			cvId: other.id,
			salary: { salaryMin: 40000, salaryMax: 50000 },
		});

		expect(again).toEqual(first);
		expect(again).toMatchObject({ cvId: cv.id, ...salary });
	});

	it("gives a candidate who applied the first application, even after the job closed", async () => {
		const { userId, cv } = await candidate();
		const orgId = newOrgId();
		const open = await job(orgId);
		const first = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
		await jobs.close(orgId, open.id);

		const again = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });

		expect(again).toEqual(first);
		expect(again).toMatchObject({ userId, jobId: open.id });
	});

	it("keeps the CV it was sent with when the candidate removes it from their list", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Galal - Frontend.pdf", size: 1000, sha256: newSha256() },
		});
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });

		await cvs.remove(userId, cv.id);

		expect(await applications.get(userId, open.id)).toEqual(applied);
		expect((await cvs.list(userId)).map(({ id }) => id)).not.toContain(cv.id);
	});
});

describe("Applications.list and view", () => {
	it("lists the candidate's applications with their jobs and CVs, latest first", async () => {
		const { userId, cv } = await candidate();
		const [first, second] = [await job(newOrgId()), await job(newOrgId())];
		const applied = await applications.apply({ userId, jobId: first.id, cvId: cv.id, salary });
		await new Promise((resolve) => setTimeout(resolve, 5));
		await applications.apply({ userId, jobId: second.id, cvId: cv.id, salary });

		const list = await applications.list(userId);

		/** The application as applied, but each stage's state, which only the recruiter's page reads. */
		const { states, ...shown } = applied;
		expect(states).toEqual({ analysis: "reading" });
		expect(list.map((application) => application.jobId)).toEqual([second.id, first.id]);
		expect(list.at(1)).toMatchObject({
			...shown,
			cvName: "Galal.pdf",
			job: {
				id: first.id,
				code: first.code,
				status: "open",
				role: "Frontend Engineer",
				seniority: "mid",
				employmentType: "full-time",
				workplace: "hybrid",
			},
		});
		expect(await applications.list((await candidate()).userId)).toEqual([]);
	});

	it("lists each application with what says where it stands, none before its stage", async () => {
		const { userId, cv } = await candidate();
		const [first, second] = [await job(newOrgId()), await job(newOrgId())];
		const early = await applications.apply({ userId, jobId: first.id, cvId: cv.id, salary });
		await new Promise((resolve) => setTimeout(resolve, 5));
		const far = await applications.apply({ userId, jobId: second.id, cvId: cv.id, salary });
		const screening = await inviteTo({ applicationId: far.id, kind: "screening" });
		await submissions.assign({ applicationId: far.id, assignedAt: 1 });
		const technical = await inviteTo({ applicationId: far.id, kind: "technical" });

		const [farListed, earlyListed] = await applications.list(userId);

		expect(farListed).toMatchObject({
			id: far.id,
			screening: { id: screening, kind: "screening" },
			submission: { applicationId: far.id, assignedAt: 1, submittedAt: null },
			technical: { id: technical, kind: "technical" },
		});
		expect(earlyListed).toMatchObject({
			id: early.id,
			screening: null,
			submission: null,
			technical: null,
		});
	});

	it("views one of the candidate's applications, never someone else's", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });

		expect(await applications.view(userId, applied.id)).toMatchObject({
			id: applied.id,
			job: { code: open.code },
		});
		expect(await applications.view((await candidate()).userId, applied.id)).toBeNull();
		expect(await applications.view(userId, UNKNOWN_APPLICATION)).toBeNull();
	});
});

/**
 * Applies a fresh candidate to the job, with the salary given, and returns the application. The
 * pause keeps every application's time apart, so "newest first" has one answer.
 */
async function applicant(
	jobId: JobId,
	{ range = salary, ...profile }: Profile & { range?: Salary } = {},
) {
	const { userId, cv } = await candidate(profile);
	const applied = await applications.apply({ userId, jobId, cvId: cv.id, salary: range });
	await new Promise((resolve) => setTimeout(resolve, 5));
	return { ...applied, cv };
}

/** The candidate's account, named and with the email given, as signing up makes it. */
async function account(
	userId: UserId,
	{ firstName, lastName, email }: { firstName: string; lastName: string | null; email: string },
) {
	await db
		.insertInto("users")
		.values({ id: userId, email, type: "candidate", firstName, lastName, createdAt: Date.now() })
		.execute();
}

/**
 * The first page of a job's applicants, newest first, at `stage`, of those a `search` names and
 * `filters` keep when given.
 */
function firstPage({
	stage = null,
	...scope
}: {
	orgId: OrgId;
	jobId: JobId;
	stage?: Stage | null;
	search?: string;
	filters?: ApplicantFilters;
}) {
	return applications.pageForJob({ ...scope, stage, sort: "newest", limit: 10, after: null });
}

describe("Applications.pageForJob, countByStage and countForJob", () => {
	it("reads the job's applicants, latest first, with where they live and their experience", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const first = await applicant(open.id, { experienceYears: 5 });
		const second = await applicant(open.id, { experienceYears: 2, place: "Red Sea" });
		await applicant((await job(newOrgId())).id);

		const list = (await firstPage({ orgId, jobId: open.id })).items;

		expect(list.map(({ id }) => id)).toEqual([second.id, first.id]);
		expect(list.at(0)?.location).toMatchObject({ name: { en: "Red Sea" }, parent: null });
		expect(list.at(1)).toEqual({
			id: first.id,
			jobId: open.id,
			userId: first.userId,
			...salary,
			createdAt: first.createdAt,
			experienceYears: 5,
			location: {
				id: expect.any(String),
				name: { ar: expect.any(String), en: "Maadi" },
				parent: { name: { ar: expect.any(String), en: "Cairo" } },
			},
			progress: { stage: "analysis", state: "reading", since: first.createdAt },
		});
		expect(await applications.countForJob(orgId, open.id)).toBe(2);
	});

	it.each(STAGES)(
		"finds one saved at %s at that stage on the list and their page",
		async (saved) => {
			const orgId = newOrgId();
			const open = await job(orgId);
			const applied = await applicant(open.id);
			await applications.saveProgress(applied.id, { stage: saved, state: "completed" });

			expect((await firstPage({ orgId, jobId: open.id, stage: saved })).items).toMatchObject([
				{ id: applied.id, progress: { stage: saved, state: "completed" } },
			]);
			for (const stage of STAGES.filter((stage) => stage !== saved))
				expect((await firstPage({ orgId, jobId: open.id, stage })).items).toEqual([]);
			expect(await applications.countByStage({ orgId, jobId: open.id })).toEqual(
				byStage((stage) => (stage === saved ? 1 : 0)),
			);
			const page = await applications.viewForOrg({ orgId, jobId: open.id, id: applied.id });
			expect(page?.progress).toMatchObject({ stage: saved, state: "completed" });
			expect(page?.states[saved]).toBe("completed");
		},
	);

	it("reads each stage's own state on their page, null for one passed over or not reached", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const applied = await applicant(open.id);
		await applications.saveProgress(applied.id, { stage: "analysis", state: "analyzed" });
		await applications.saveProgress(applied.id, { stage: "assessment", state: "assigned" });

		const page = await applications.viewForOrg({ orgId, jobId: open.id, id: applied.id });

		expect(page?.states).toEqual({
			analysis: "analyzed",
			screening: null,
			assessment: "assigned",
			technical: null,
		});
	});

	it("forgets the stages after the one saved, as a rewind undid them", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const applied = await applicant(open.id);
		await applications.saveProgress(applied.id, { stage: "screening", state: "completed" });
		await applications.saveProgress(applied.id, { stage: "technical", state: "invited" });
		await applications.saveProgress(applied.id, { stage: "screening", state: "invited" });

		const page = await applications.viewForOrg({ orgId, jobId: open.id, id: applied.id });

		expect(page?.states).toEqual({
			analysis: "reading",
			screening: "invited",
			assessment: null,
			technical: null,
		});
	});

	it("keeps `since` while the stage stays, and moves it with the stage", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const applied = await applicant(open.id);
		const later = applied.createdAt + 1_000;
		const clock = vi.spyOn(Date, "now").mockReturnValue(later);

		/** The applicant's progress as their job lists it. */
		const progress = async () => (await firstPage({ orgId, jobId: open.id })).items.at(0)?.progress;

		await applications.saveProgress(applied.id, { stage: "analysis", state: "analyzed" });
		expect(await progress()).toEqual({
			stage: "analysis",
			state: "analyzed",
			since: applied.createdAt,
		});

		await applications.saveProgress(applied.id, { stage: "screening", state: "inviting" });
		expect(await progress()).toEqual({ stage: "screening", state: "inviting", since: later });
		clock.mockRestore();
	});

	it("refuses a state no applicant can be in", async () => {
		const applied = await applicant((await job(newOrgId())).id);
		const standing = JSON.parse('{ "stage": "analysis", "state": "nope" }');

		await expect(applications.saveProgress(applied.id, standing)).rejects.toThrow();
	});

	it("narrows to those whose name or email holds the search, whatever its case", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const word = newWord();
		const galal = await applicant(open.id);
		const omar = await applicant(open.id);
		/** A deleted account's application, which no search finds. */
		await applicant(open.id);
		await account(galal.userId, { firstName: "Galal", lastName: word, email: `galal@${word}.net` });
		await account(omar.userId, { firstName: "Omar", lastName: null, email: `${word}@xhire.net` });

		/** The ids of those the search finds, newest first. */
		const found = async (search: string) =>
			(await firstPage({ orgId, jobId: open.id, search })).items.map((item) => item.id);

		expect(await found(` GALAL ${word.toUpperCase()} `)).toEqual([galal.id]);
		expect(await found(word)).toEqual([omar.id, galal.id]);
		expect(await found("omar")).toEqual([omar.id]);
		expect(await found("galal omar")).toEqual([]);
		expect(
			await applications.countByStage({ orgId, jobId: open.id, search: "galal" }),
		).toMatchObject({ analysis: 1 });
		expect(
			await applications.countByStage({ orgId, jobId: open.id, search: newWord() }),
		).toMatchObject({ analysis: 0 });
	});

	it("gives nothing for a job with no applicants yet", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);

		expect(await firstPage({ orgId, jobId: open.id })).toEqual({ items: [], next: null });
		expect(await applications.countForJob(orgId, open.id)).toBe(0);
	});

	it("gives another organization nothing, even with the job's id", async () => {
		const open = await job(newOrgId());
		await applicant(open.id);
		const other = newOrgId();

		expect((await firstPage({ orgId: other, jobId: open.id })).items).toEqual([]);
		expect(await applications.countByStage({ orgId: other, jobId: open.id })).toEqual(
			byStage(() => 0),
		);
		expect(await applications.countForJob(other, open.id)).toBe(0);
	});
});

describe("Applications' filters and placesForJob", () => {
	it("keeps those any value chosen in each filter set matches, and counts only them", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const cairo = await place("Cairo");
		const maadi = await applicant(open.id, { experienceYears: 5 });
		const redSea = await applicant(open.id, {
			experienceYears: 1,
			place: "Red Sea",
			range: { salaryMin: 9000, salaryMax: 12000 },
		});
		const unsaid = await applicant(open.id, {
			experienceYears: null,
			place: "Nasr City",
			range: { salaryMin: 50000, salaryMax: 60000 },
		});

		/** The ids of those the filters keep, newest first; a filter not given is empty. */
		const kept = async (filters: Partial<ApplicantFilters>) =>
			(
				await firstPage({ orgId, jobId: open.id, filters: { ...NO_APPLICANT_FILTERS, ...filters } })
			).items.map((item) => item.id);

		expect(await kept({})).toEqual([unsaid.id, redSea.id, maadi.id]);
		expect(await kept({ places: [cairo.id] })).toEqual([unsaid.id, maadi.id]);
		expect(await kept({ places: [...PLACES_NO_ONE_LIVES_IN, cairo.id] })).toEqual([
			unsaid.id,
			maadi.id,
		]);
		expect(await kept({ experience: ["0-2", "3-5"] })).toEqual([redSea.id, maadi.id]);
		expect(await kept({ salary: ["under-10k", "50k-plus"] })).toEqual([unsaid.id, redSea.id]);
		expect(await kept({ salary: ["20k-30k"] })).toEqual([maadi.id]);
		expect(await kept({ places: [cairo.id], experience: ["0-2"] })).toEqual([]);
		expect(await kept({ stages: ["analysis"], statuses: ["in-progress"] })).toHaveLength(3);
		expect(await kept({ stages: ["screening"] })).toEqual([]);
		expect(await kept({ statuses: ["done", "stopped"] })).toEqual([]);
		expect(
			await applications.countByStage({
				orgId,
				jobId: open.id,
				filters: { ...NO_APPLICANT_FILTERS, places: [cairo.id] },
			}),
		).toEqual({ ...byStage(() => 0), analysis: 2 });
	});

	it("lists the places applicants live in, a district as its governorate, the most first", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		await applicant(open.id, { place: "Red Sea" });
		await applicant(open.id);
		await applicant(open.id, { place: "Nasr City" });
		const cairo = await place("Cairo");

		expect(await applications.placesForJob(orgId, open.id)).toEqual([
			{ id: cairo.id, name: cairo.name },
			{ id: (await place("Red Sea")).id, name: expect.objectContaining({ en: "Red Sea" }) },
		]);
		expect(await applications.placesForJob(newOrgId(), open.id)).toEqual([]);
	});
});

/**
 * More places than D1 takes parameters (100) if each were bound alone, twice over (a place and
 * its districts): 60 × 2 = 120.
 */
const PLACES_NO_ONE_LIVES_IN = Array.from({ length: 60 }, () => newLocationId());

/** A seeded place, by its name. */
async function place(name: string) {
	const found = await locations.find(null, name);
	if (found === null) throw new Error(`${name} should be seeded`);
	return found;
}

describe("Applications.hasApplied", () => {
	it("says whether the user applied to any of the organization's jobs", async () => {
		const applied = await application();
		const other = await application();

		expect(await applications.hasApplied(applied)).toBe(true);
		expect(await applications.hasApplied({ orgId: other.orgId, userId: applied.userId })).toBe(
			false,
		);
		expect(await applications.hasApplied({ orgId: newOrgId(), userId: applied.userId })).toBe(
			false,
		);
	});
});
/** The ids of a job's applicants in a sort, every page of `limit` read in order. */
async function paged(orgId: OrgId, jobId: JobId, sort: ApplicantSort, limit: number) {
	const ids: string[] = [];
	let after: string | null = null;
	do {
		const page: Page<Applicant> = await applications.pageForJob({
			orgId,
			jobId,
			stage: null,
			sort,
			limit,
			after,
		});
		ids.push(...page.items.map(({ id }) => id));
		after = page.next;
	} while (after !== null);
	return ids;
}

describe("Applications.pageForJob", () => {
	it("pages each sort in its order, ties to the latest, each applicant once", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const none = await applicant(open.id, {
			experienceYears: null,
			range: { salaryMin: 30000, salaryMax: 40000 },
		});
		const wide = await applicant(open.id, {
			experienceYears: 2,
			range: { salaryMin: 12000, salaryMax: 20000 },
		});
		const senior = await applicant(open.id, {
			experienceYears: 5,
			range: { salaryMin: 12000, salaryMax: 15000 },
		});
		const latest = await applicant(open.id, {
			experienceYears: 2,
			range: { salaryMin: 12000, salaryMax: 15000 },
		});

		expect(await paged(orgId, open.id, "newest", 1)).toEqual(
			[latest, senior, wide, none].map(({ id }) => id),
		);
		expect(await paged(orgId, open.id, "experience", 1)).toEqual(
			[senior, latest, wide, none].map(({ id }) => id),
		);
		expect(await paged(orgId, open.id, "salary", 1)).toEqual(
			[latest, senior, wide, none].map(({ id }) => id),
		);
		expect(await paged(newOrgId(), open.id, "newest", 2)).toEqual([]);
	});

	it("pages on past a candidate who gave no experience", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const first = await applicant(open.id, { experienceYears: null });
		const second = await applicant(open.id, { experienceYears: null });

		expect(await paged(orgId, open.id, "experience", 1)).toEqual([second.id, first.id]);
	});

	it("refuses a cursor read in another sort", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		await applicant(open.id);
		await applicant(open.id);
		const { next } = await applications.pageForJob({
			orgId,
			jobId: open.id,
			stage: null,
			sort: "newest",
			limit: 1,
			after: null,
		});

		await expect(
			applications.pageForJob({
				orgId,
				jobId: open.id,
				stage: null,
				sort: "salary",
				limit: 1,
				after: next,
			}),
		).rejects.toThrow(CursorError);
	});
});

describe("Applications.viewForOrg and cvForOrg", () => {
	it("views an applicant with their contacts, skills strongest first, and the CV they sent", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const [react, typescript] = await Promise.all([
			skills.find(null, "React"),
			skills.find(null, "TypeScript"),
		]);
		if (react === null || typescript === null) throw new Error("skills should be seeded");
		const { userId, cv } = await candidate({ skillIds: [typescript.id, react.id] });
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
		const ref = { orgId, jobId: open.id, id: applied.id };

		const viewed = await applications.viewForOrg(ref);

		expect(viewed).toMatchObject({
			id: applied.id,
			jobId: open.id,
			userId,
			...salary,
			experienceYears: 3,
			phone: "+201001234567",
			github: "galal-ahmed",
			linkedin: null,
			portfolio: null,
			cvId: cv.id,
			cvName: "Galal.pdf",
		});
		expect(viewed?.skills.map(({ id }) => id)).toEqual([typescript.id, react.id]);
		expect(await applications.cvForOrg(ref)).toEqual(cv);
	});

	it("still opens the CV sent after the candidate removes it from their list", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const applied = await applicant(open.id);
		await cvs.add({
			userId: applied.userId,
			key: `cvs/${applied.userId}/second.pdf`,
			file: { name: "Galal - Frontend.pdf", size: 1000, sha256: newSha256() },
		});
		await cvs.remove(applied.userId, applied.cv.id);
		const ref = { orgId, jobId: open.id, id: applied.id };

		expect(await applications.viewForOrg(ref)).toMatchObject({
			cvId: applied.cv.id,
			cvName: "Galal.pdf",
		});
		expect(await applications.cvForOrg(ref)).toMatchObject({
			id: applied.cv.id,
			key: applied.cv.key,
			removedAt: expect.any(Number),
		});
	});

	it("gives nothing to another organization, under another job, or for an unknown id", async () => {
		const orgId = newOrgId();
		const open = await job(orgId);
		const applied = await applicant(open.id);
		const refs = [
			{ orgId: newOrgId(), jobId: open.id, id: applied.id },
			{ orgId, jobId: (await job(orgId)).id, id: applied.id },
			{ orgId, jobId: open.id, id: UNKNOWN_APPLICATION },
		];

		for (const ref of refs) {
			expect(await applications.viewForOrg(ref)).toBeNull();
			expect(await applications.cvForOrg(ref)).toBeNull();
		}
	});
});

describe("Applications.get", () => {
	it("returns null before the candidate applies", async () => {
		const { userId } = await candidate();
		const open = await job(newOrgId());

		expect(await applications.get(userId, open.id)).toBeNull();
	});
});

describe("Applications.byId", () => {
	it("returns any application by its id, and null for an unknown one", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });

		expect(await applications.byId(applied.id)).toEqual(applied);
		expect(await applications.byId(UNKNOWN_APPLICATION)).toBeNull();
	});
});

/** A week from the epoch, in ms: any moment after an invitation. */
const EXPIRES_AT = 604_800_000;

/** Credit enough for every stage, in piastres. */
const CREDIT = egp(10_000).units;

/** A fresh candidate's application to a fresh job, with the organisation hiring. */
async function applyToFreshJob() {
	const orgId = newOrgId();
	const { userId, cv } = await candidate();
	const open = await job(orgId);
	const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
	return { orgId, userId, applicationId: applied.id };
}

/**
 * Invites the candidate at 1 to an interview of this kind, whose plan has no sections, until
 * `expiresAt`; its id.
 */
async function inviteTo({
	applicationId,
	kind,
	expiresAt = EXPIRES_AT,
}: {
	applicationId: ApplicationId;
	kind: "screening" | "technical";
	expiresAt?: number;
}): Promise<InterviewId> {
	const id = newInterviewId();
	await interviews.invite({
		id,
		applicationId,
		kind,
		plan: `interviews/${applicationId}/${id}/plan.json`,
		invitedAt: 1,
		expiresAt,
		sections: [],
	});
	return id;
}

describe("Applications.neighboursForJob", () => {
	/**
	 * Three applicants to a fresh job, applied in this order: `low` (no experience given, the
	 * lowest salary), `mid` (2 years, the middle salary) and `senior` (5 years, the highest), the
	 * senior moved on to screening.
	 */
	async function threeApplicants() {
		const orgId = newOrgId();
		const open = await job(orgId);
		const low = await applicant(open.id, {
			experienceYears: null,
			range: { salaryMin: 12000, salaryMax: 15000 },
		});
		const mid = await applicant(open.id, {
			experienceYears: 2,
			range: { salaryMin: 20000, salaryMax: 25000 },
		});
		const senior = await applicant(open.id, {
			experienceYears: 5,
			range: { salaryMin: 30000, salaryMax: 40000 },
		});
		await applications.saveProgress(senior.id, { stage: "screening", state: "started" });
		return { orgId, jobId: open.id, low: low.id, mid: mid.id, senior: senior.id };
	}

	it("reads the ones on either side and its place, in each sort as the list orders them", async () => {
		const { orgId, jobId, low, mid, senior } = await threeApplicants();

		/** Where `id` sits in the ungrouped list, in `sort`. */
		const around = (id: ApplicationId, sort: ApplicantSort) =>
			applications.neighboursForJob({ orgId, jobId, id, sort, stages: null });

		/** Newest first: senior, mid, low. */
		expect(await around(mid, "newest")).toEqual({
			previous: senior,
			next: low,
			place: 2,
			total: 3,
		});
		expect(await around(senior, "newest")).toEqual({ next: mid, place: 1, total: 3 });
		expect(await around(low, "newest")).toEqual({ previous: mid, place: 3, total: 3 });

		/** Most experienced first, who gave none last: senior, mid, low. */
		expect(await around(low, "experience")).toEqual({ previous: mid, place: 3, total: 3 });

		/** Lowest salary first: low, mid, senior. */
		expect(await around(low, "salary")).toEqual({ next: mid, place: 1, total: 3 });
		expect(await around(senior, "salary")).toEqual({ previous: mid, place: 3, total: 3 });
	});

	it("runs stage by stage when the list is grouped, in the stages' order", async () => {
		const { orgId, jobId, low, mid, senior } = await threeApplicants();

		/** Where `id` sits in the list grouped under `stages`, the lowest salary first in each. */
		const around = (id: ApplicationId, stages: readonly Stage[]) =>
			applications.neighboursForJob({ orgId, jobId, id, sort: "salary", stages });

		/** Analysis first: low, mid (by salary), then senior at screening. */
		expect(await around(senior, STAGES)).toEqual({ previous: mid, place: 3, total: 3 });

		/** Screening first: senior, then low, mid. */
		expect(await around(senior, ["screening", "analysis"])).toEqual({
			next: low,
			place: 1,
			total: 3,
		});

		/** A stage the order leaves out comes after them all: low, mid, then senior. */
		expect(await around(senior, ["analysis"])).toEqual({ previous: mid, place: 3, total: 3 });
	});

	it("counts only those the filters keep, and none for one they leave out", async () => {
		const { orgId, jobId, low, mid, senior } = await threeApplicants();
		const filters: ApplicantFilters = { ...NO_APPLICANT_FILTERS, experience: ["0-2", "3-5"] };

		/** Where `id` sits among those who gave 0 to 5 years (mid and senior), newest first. */
		const around = (id: ApplicationId) =>
			applications.neighboursForJob({ orgId, jobId, id, filters, sort: "newest", stages: null });

		expect(await around(mid)).toEqual({ previous: senior, place: 2, total: 2 });
		expect(await around(low)).toBeNull();
	});

	it("holds nothing for an unknown id, another job, or another organization's job", async () => {
		const { orgId, jobId, mid } = await threeApplicants();
		const refs = [
			{ orgId, jobId, id: UNKNOWN_APPLICATION },
			{ orgId, jobId: (await job(orgId)).id, id: mid },
			{ orgId: newOrgId(), jobId, id: mid },
		];

		for (const ref of refs) {
			expect(
				await applications.neighboursForJob({ ...ref, sort: "newest", stages: null }),
			).toBeNull();
		}
	});
});

describe("Applications.getFullState", () => {
	it("reads an application nothing has happened to as nothing done", async () => {
		const { applicationId } = await applyToFreshJob();

		expect(await applications.getFullState(applicationId)).toEqual({
			applicationId,
			jobId: expect.any(String),
			charges: [],
			screening: null,
			technical: null,
			submission: null,
			assessmentEvaluated: false,
			screeningEvaluated: false,
			technicalEvaluated: false,
			flagged: false,
		});
	});

	it("gives null for an unknown application, and refuses an id no uuid", async () => {
		expect(await applications.getFullState(UNKNOWN_APPLICATION)).toBeNull();
		await expect(applications.getFullState(MALFORMED_APPLICATION)).rejects.toThrow();
	});

	it("reads every row a run rebuilds its Temporal state from, in one query", async () => {
		const { orgId, userId, applicationId } = await applyToFreshJob();
		await transactions.grant({
			orgId,
			actorId: userId,
			amount: CREDIT,
			note: "Pilot",
		});
		const hold = () =>
			transactions.hold({ id: newTransactionId(), applicationId, stage: "screening" });
		const cancelled = await hold();
		if (cancelled === null) throw new Error("the stage should be held");
		await transactions.cancel(cancelled.id);
		const pending = await hold();
		if (pending === null) throw new Error("the stage should be held again");
		const screening = await inviteTo({ applicationId, kind: "screening" });
		const technical = await inviteTo({ applicationId, kind: "technical" });
		await interviews.end({ id: screening, reason: "covered", endedAt: 2 });
		await submissions.assign({ applicationId, assignedAt: 3 });
		await submissions.open({ applicationId, openedAt: 4 });
		await db
			.insertInto("assessmentEvaluations")
			.values({ applicationId, version: 1, report: "{}", createdAt: 5 })
			.execute();

		expect(await applications.getFullState(applicationId)).toEqual({
			applicationId,
			jobId: expect.any(String),
			charges: [
				{ id: cancelled.id, stage: "screening", status: "cancelled" },
				{ id: pending.id, stage: "screening", status: "pending" },
			],
			screening: { status: "completed", id: screening, endReason: "covered", video: null },
			technical: { status: "invited", id: technical, invitedAt: 1, startedAt: null, leftAt: null },
			submission: {
				applicationId,
				assignedAt: 3,
				openedAt: 4,
				submittedAt: null,
				repositoryUrl: null,
				dormantAt: null,
			},
			assessmentEvaluated: true,
			screeningEvaluated: false,
			technicalEvaluated: false,
			flagged: false,
		});
	});

	it("reads an interview gone dormant, with no more than a run needs", async () => {
		const applied = await applyToFreshJob();
		const id = await inviteTo({ applicationId: applied.applicationId, kind: "screening" });
		await interviews.markDormant({ id, endedAt: EXPIRES_AT });

		expect(await applications.getFullState(applied.applicationId)).toMatchObject({
			screening: { status: "dormant", id },
		});
	});

	/** The report of an evaluation, with nothing to judge when `skipped` says why. */
	function buildReport(skipped: ScreeningSkipReason | null): InterviewReport {
		return {
			skipped,
			summary: {
				reason: "covered",
				must: { done: 1, total: 1 },
				talkedMs: 60_000,
				transcripts: { read: 1, lost: 0 },
			},
			answers: skipped === null ? { experience: { concrete: 1 } } : {},
			prompt: skipped === null ? "prompts/evaluation.txt" : null,
		};
	}

	/** An evaluation of the interview, as the engine saves it. */
	function buildEvaluation({
		interviewId,
		skipped,
	}: {
		/** The interview it is of. */
		interviewId: InterviewId;
		/** Why it was skipped; null when Clef answered. */
		skipped: ScreeningSkipReason | null;
	}): InterviewEvaluation {
		return { interviewId, version: 1, report: buildReport(skipped), createdAt: 2 };
	}

	it("says the screening interview was evaluated only once a report that was not skipped is saved", async () => {
		const applied = await applyToFreshJob();
		const applicationId = applied.applicationId;
		const interviewId = await inviteTo({ applicationId, kind: "screening" });
		expect(await applications.getFullState(applicationId)).toMatchObject({
			screeningEvaluated: false,
		});

		await interviews.saveEvaluation(buildEvaluation({ interviewId, skipped: "no-transcript" }));
		expect(await applications.getFullState(applicationId)).toMatchObject({
			screeningEvaluated: false,
		});

		await interviews.saveEvaluation(buildEvaluation({ interviewId, skipped: null }));
		expect(await applications.getFullState(applicationId)).toMatchObject({
			screeningEvaluated: true,
		});
	});

	it("takes no report of the technical interview, or another application's, for the screening interview's", async () => {
		const applied = await applyToFreshJob();
		const applicationId = applied.applicationId;
		await inviteTo({ applicationId, kind: "screening" });
		const technical = await inviteTo({ applicationId, kind: "technical" });
		const other = await applyToFreshJob();
		const screenedOther = await inviteTo({
			applicationId: other.applicationId,
			kind: "screening",
		});

		await interviews.saveEvaluation(buildEvaluation({ interviewId: technical, skipped: null }));
		await interviews.saveEvaluation(buildEvaluation({ interviewId: screenedOther, skipped: null }));

		expect(await applications.getFullState(applicationId)).toMatchObject({
			screeningEvaluated: false,
			technicalEvaluated: true,
		});
		expect(await applications.getFullState(other.applicationId)).toMatchObject({
			screeningEvaluated: true,
			technicalEvaluated: false,
		});
	});

	it("says the technical interview was evaluated only once a report that was not skipped is saved", async () => {
		const applied = await applyToFreshJob();
		const applicationId = applied.applicationId;
		const interviewId = await inviteTo({ applicationId, kind: "technical" });
		const summary: TechnicalSummary = {
			reason: "covered",
			must: { done: 0, total: 1 },
			handover: false,
			approaches: [],
			talkedMs: 0,
			transcripts: { read: 0, lost: 1 },
		};

		await interviews.saveEvaluation({
			interviewId,
			version: 1,
			report: {
				skipped: "no-half-judged",
				summary,
				answers: {},
				prompts: { review: null, coding: null },
			},
			createdAt: 2,
		});

		expect(await applications.getFullState(applicationId)).toMatchObject({
			technicalEvaluated: false,
		});
	});
});

describe("Applications.recordPhaseReported and reserveAdvances", () => {
	const MOVE = {
		from: { name: "analysis", sub: "analyzed" },
		to: { name: "screening", sub: "inviting" },
	};

	/** What a job's fresh run reads of the one application in this job. */
	async function readSynced(jobId: JobId) {
		const state = await new Jobs().readFullState(jobId);
		const only = state?.applications.at(0);
		if (only === undefined) throw new Error("the application should exist");
		return { version: only.version, advance: only.advance };
	}

	it("gives each report a higher version, from 1", async () => {
		const applied = await application();

		expect(await applications.recordPhaseReported(applied.applicationId)).toBe(1);
		expect(await applications.recordPhaseReported(applied.applicationId)).toBe(2);
		expect(await readSynced(applied.jobId)).toEqual({ version: 2, advance: null });
	});

	it("keeps the move reserved, leaving the version as it was, however often it is written", async () => {
		const applied = await application();
		await applications.recordPhaseReported(applied.applicationId);

		await applications.reserveAdvances([{ applicationId: applied.applicationId, ...MOVE }]);
		await applications.reserveAdvances([{ applicationId: applied.applicationId, ...MOVE }]);

		expect(await readSynced(applied.jobId)).toEqual({ version: 1, advance: MOVE });
	});

	it("reserves a move before any report", async () => {
		const applied = await application();

		await applications.reserveAdvances([{ applicationId: applied.applicationId, ...MOVE }]);

		expect(await readSynced(applied.jobId)).toEqual({ version: 0, advance: MOVE });
	});

	it("clears the reserved move at the next report", async () => {
		const applied = await application();
		await applications.reserveAdvances([{ applicationId: applied.applicationId, ...MOVE }]);

		expect(await applications.recordPhaseReported(applied.applicationId)).toBe(1);

		expect(await readSynced(applied.jobId)).toEqual({ version: 1, advance: null });
	});

	it("does nothing for no moves", async () => {
		await expect(applications.reserveAdvances([])).resolves.toBeUndefined();
	});
});

/** The table's own checks, written to directly, past the model. */
describe("the applications table", () => {
	it("refuses a row without a salary", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());

		const insert = sql`INSERT INTO applications (id, job_id, user_id, cv_id, created_at)
			VALUES (${crypto.randomUUID()}, ${open.id}, ${userId}, ${cv.id}, ${Date.now()})`;

		await expect(insert.execute(db)).rejects.toThrow(/NOT NULL/);
	});
});
