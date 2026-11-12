import { newCuratedAssessment } from "@test/fixtures";
import { companyCopy, draftAsking } from "@test/questions";
import { candidate, graded, ourQuestion, job as publishedJob } from "@test/seed";
import {
	type ApplicationId,
	type JobId,
	newJobId,
	newOrgId,
	newUserId,
	type OrgId,
	type SkillId,
} from "@xhire/common";
import { times } from "remeda";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Applications } from "@/models/applications";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Questions } from "@/models/questions";
import { CuratedQuestions } from "@/models/questions/curated";
import { Skills } from "@/models/skills";
import {
	type Draft,
	type Job,
	type JobPage,
	type JobPatch,
	MAX_FILTER_PLACES,
	MAX_FILTER_SKILLS,
	NO_FILTERS,
	type OpeningFilters,
} from "@/schemas/jobs";
import type { Location } from "@/schemas/locations";
import type { Skill } from "@/schemas/skills";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

afterEach(() => {
	vi.restoreAllMocks();
});

const jobs = new Jobs();
const applications = new Applications();
const assessments = new Assessments();
const ours = assessments.curated;
const locations = new Locations();
const questions = new Questions();
const curatedQuestions = new CuratedQuestions();
const skills = new Skills();

/** A place from our seeded list. */
async function seededPlace(name: string): Promise<Location> {
	const location = await locations.find(newOrgId(), name);
	if (location === null) throw new Error(`${name} should be seeded`);
	return location;
}

/** A skill from our catalogue. */
async function catalogued(name: string): Promise<Skill> {
	const skill = await skills.find(newOrgId(), name);
	if (skill === null) throw new Error(`${name} should be in the catalogue`);
	return skill;
}

const [react, typescript, go] = await Promise.all([
	catalogued("React"),
	catalogued("TypeScript"),
	catalogued("Go"),
]);

/** A draft with every field and skill filled in, ready to publish. */
async function completeDraft(orgId: OrgId): Promise<Job> {
	const job = await jobs.create(orgId, newUserId());
	const [location, assessmentId, question] = await Promise.all([
		seededPlace("New Cairo"),
		graded(),
		ourQuestion(),
	]);
	await jobs.setSkills(orgId, job.id, [react.id, typescript.id]);
	const updated = await jobs.update(orgId, job.id, {
		role: "Senior Frontend Engineer",
		description: "Build our hiring dashboard.",
		seniority: "senior",
		employmentType: "full-time",
		workplace: "hybrid",
		locationId: location.id,
		assessmentId,
		questionId: question.id,
	});
	if (updated === null) throw new Error("the draft should have been updated");
	return updated;
}

/** The ids of a job's skills, in order. */
async function skillIds(jobId: JobId): Promise<SkillId[]> {
	return (await jobs.readSkills(jobId)).map((skill) => skill.id);
}

describe("Jobs.create, get and list", () => {
	it("creates an empty draft", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const job = await jobs.create(orgId, createdBy);

		expect(job).toMatchObject({
			orgId,
			createdBy,
			status: "draft",
			role: null,
			description: null,
			seniority: null,
			employmentType: null,
			workplace: null,
			locationId: null,
			assessmentId: null,
			publishedAt: null,
			closedAt: null,
		});
		expect(job.code).toMatch(/^[0-9A-Za-z]{7}$/);
		expect(await jobs.readOrgJob(orgId, job.id)).toEqual(job);
	});

	it("gives every job its own code", async () => {
		const orgId = newOrgId();
		const created = await Promise.all(
			Array.from({ length: 20 }, () => jobs.create(orgId, newUserId())),
		);

		expect(new Set(created.map((job) => job.code)).size).toBe(20);
	});

	it("draws another code when the first is taken", async () => {
		const orgId = newOrgId();
		const taken = await jobs.create(orgId, newUserId());
		// The first code drawn is the taken one: its 7 random bytes spell it. Other draws
		// (the job's UUID) stay random.
		const bytes = Array.from(taken.code, (char) => BASE62.indexOf(char));
		const random = crypto.getRandomValues.bind(crypto);
		let drawn = false;
		vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
			if (drawn || !(array instanceof Uint8Array) || array.length !== 7) return random(array);
			drawn = true;
			array.set(bytes);
			return array;
		});

		const job = await jobs.create(orgId, newUserId());

		expect(job.code).not.toBe(taken.code);
	});

	it("scopes jobs to their organization", async () => {
		const job = await jobs.create(newOrgId(), newUserId());

		expect(await jobs.readOrgJob(newOrgId(), job.id)).toBeNull();
	});
});

describe("Jobs.readJob", () => {
	it("returns any organization's job by its id, and null for an unknown one", async () => {
		const job = await jobs.create(newOrgId(), newUserId());

		expect(await jobs.readJob(job.id)).toEqual(job);
		expect(await jobs.readJob(newJobId())).toBeNull();
	});
});

describe("Jobs.listOpenIds", () => {
	it("lists the organization's open jobs, and only those", async () => {
		const orgId = newOrgId();
		const open = await publishedJob(orgId);
		await publishedJob(orgId, { publish: false });
		await publishedJob(newOrgId());

		expect(await jobs.listOpenIds(orgId)).toEqual([open.id]);
	});
});

describe("Jobs.readFullState", () => {
	/** A fresh candidate's application to this job. */
	async function applyTo(jobId: JobId): Promise<ApplicationId> {
		const { userId, cv } = await candidate();
		const salary = { salaryMin: 20000, salaryMax: 30000 };
		const applied = await applications.apply({ userId, jobId, cvId: cv.id, salary });
		return applied.id;
	}

	it("reads the applications a run rebuilds its Temporal state from, and only the job's", async () => {
		const open = await publishedJob(newOrgId());
		const ids = [await applyTo(open.id), await applyTo(open.id)];
		await applyTo((await publishedJob(newOrgId())).id);

		const state = await jobs.readFullState(open.id);

		expect(state?.applications.map(({ applicationId }) => applicationId).sort()).toEqual(
			ids.sort(),
		);
		expect(state?.applications.at(0)).toEqual({
			applicationId: expect.any(String),
			jobId: open.id,
			charges: [],
			screening: null,
			technical: null,
			submission: null,
			assessmentEvaluated: false,
			screeningEvaluated: false,
			technicalEvaluated: false,
			flagged: false,
			version: 0,
			advance: null,
		});
	});

	it("reads the applications oldest first", async () => {
		const open = await publishedJob(newOrgId());
		const clock = vi.spyOn(Date, "now");
		clock.mockReturnValue(2_000);
		const later = await applyTo(open.id);
		clock.mockReturnValue(1_000);
		const earlier = await applyTo(open.id);
		clock.mockRestore();

		const state = await jobs.readFullState(open.id);

		expect(state?.applications.map(({ applicationId }) => applicationId)).toEqual([earlier, later]);
	});

	it("reads a job with no applications as none", async () => {
		const open = await publishedJob(newOrgId());

		expect(await jobs.readFullState(open.id)).toEqual({ applications: [] });
	});

	it("gives null for an unknown job, and refuses an id no uuid", async () => {
		expect(await jobs.readFullState(newJobId())).toBeNull();
		// @ts-expect-error A bad id, which the model must refuse however it was called.
		await expect(jobs.readFullState("nope")).rejects.toThrow();
	});
});

describe("Jobs.list", () => {
	// The ids of a page's jobs, in order.
	function ids(page: JobPage): string[] {
		return page.jobs.map((job) => job.id);
	}

	it("pages through the organization's jobs, newest first", async () => {
		const orgId = newOrgId();
		const [first, second, third] = [
			await jobs.create(orgId, newUserId()),
			await jobs.create(orgId, newUserId()),
			await jobs.create(orgId, newUserId()),
		];
		await jobs.create(newOrgId(), newUserId());

		const page = await jobs.list({ orgId, from: null, limit: 2 });
		expect(ids(page)).toEqual([third.id, second.id]);
		expect(page.next).toBe(first.id);

		const last = await jobs.list({ orgId, from: page.next, limit: 2 });
		expect(ids(last)).toEqual([first.id]);
		expect(last.next).toBeNull();
	});

	it("keeps its pages when jobs are created between them", async () => {
		const orgId = newOrgId();
		const first = await jobs.create(orgId, newUserId());
		const second = await jobs.create(orgId, newUserId());
		const page = await jobs.list({ orgId, from: null, limit: 1 });

		await jobs.create(orgId, newUserId());

		expect(ids(page)).toEqual([second.id]);
		expect(ids(await jobs.list({ orgId, from: page.next, limit: 1 }))).toEqual([first.id]);
	});

	it("lists each job's skills in order", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		const empty = await jobs.create(orgId, newUserId());

		const page = await jobs.list({ orgId, from: null, limit: 10 });

		expect(page.jobs).toMatchObject([
			{ id: empty.id, skills: [] },
			{ id: job.id, skills: [{ id: react.id }, { id: typescript.id }] },
		]);
	});

	/** 150 jobs' ids, one parameter each, would be more than a statement binds on D1 (100). */
	it("reads the skills of a page of more jobs than one statement binds", async () => {
		const orgId = newOrgId();
		const drafts = await Promise.all(times(150, () => jobs.create(orgId, newUserId())));
		const skilled = drafts.at(0);
		if (skilled === undefined) throw new Error("No draft");
		await jobs.setSkills(orgId, skilled.id, [go.id]);

		const page = await jobs.list({ orgId, from: null, limit: 150 });

		expect(page.jobs).toHaveLength(150);
		expect(page.jobs.find((job) => job.id === skilled.id)?.skills).toMatchObject([{ id: go.id }]);
	});

	it("gives an empty page for an organization with no jobs, or another's job to start at", async () => {
		const theirs = await jobs.create(newOrgId(), newUserId());

		expect(await jobs.list({ orgId: newOrgId(), from: null, limit: 10 })).toEqual({
			jobs: [],
			next: null,
		});
		expect(await jobs.list({ orgId: newOrgId(), from: theirs.id, limit: 10 })).toEqual({
			jobs: [],
			next: null,
		});
	});
});

describe("Jobs.listOpen", () => {
	// A complete draft, published.
	async function opened(orgId: OrgId): Promise<Job> {
		const job = await completeDraft(orgId);
		const result = await jobs.publish(orgId, job.id);
		if (result?.published !== true) throw new Error("the draft should have been published");
		return result.job;
	}

	function ids(page: JobPage): string[] {
		return page.jobs.map((job) => job.id);
	}

	// Other tests publish jobs too, so each test starts its pages at its own latest job.
	it("pages through every organization's open jobs, latest published first", async () => {
		const first = await opened(newOrgId());
		const second = await opened(newOrgId());
		const third = await opened(newOrgId());

		const page = await jobs.listOpen({ from: third.id, limit: 2, filters: NO_FILTERS });
		expect(ids(page)).toEqual([third.id, second.id]);
		expect(page.next).toBe(first.id);
		expect(page.jobs.at(0)?.skills).toMatchObject([{ id: react.id }, { id: typescript.id }]);

		expect(ids(await jobs.listOpen({ from: null, limit: 1, filters: NO_FILTERS }))).toEqual([
			third.id,
		]);
	});

	it("leaves out drafts and closed jobs", async () => {
		const orgId = newOrgId();
		const draft = await completeDraft(orgId);
		const closed = await opened(orgId);
		await jobs.close(orgId, closed.id);
		const open = await opened(orgId);

		const page = await jobs.listOpen({ from: open.id, limit: 1000, filters: NO_FILTERS });

		expect(ids(page)).toContain(open.id);
		expect(ids(page)).not.toContain(closed.id);
		expect(ids(page)).not.toContain(draft.id);
	});

	it("gives an empty page from a job never published", async () => {
		const draft = await jobs.create(newOrgId(), newUserId());

		expect(await jobs.listOpen({ from: draft.id, limit: 10, filters: NO_FILTERS })).toEqual({
			jobs: [],
			next: null,
		});
	});
});

describe("Jobs.listOpen with filters", () => {
	// A complete draft with these changes and skills, published.
	async function openedWith(patch: JobPatch, skillIds: SkillId[]): Promise<Job> {
		const orgId = newOrgId();
		const draft = await completeDraft(orgId);
		await jobs.update(orgId, draft.id, patch);
		await jobs.setSkills(orgId, draft.id, skillIds);
		const result = await jobs.publish(orgId, draft.id);
		if (result?.published !== true) throw new Error("the draft should have been published");
		return result.job;
	}

	// Three jobs to filter, published in this order: a remote senior Go job in Nasr City (a
	// district of Cairo), an on-site mid React job in Smouha (Alexandria), and a junior React and
	// TypeScript contract in Cairo itself.
	async function publishThree() {
		const [nasrCity, cairo, smouha] = await Promise.all([
			seededPlace("Nasr City"),
			seededPlace("Cairo"),
			seededPlace("Smouha"),
		]);
		const remoteSeniorGo = await openedWith(
			{ seniority: "senior", workplace: "remote", locationId: nasrCity.id },
			[go.id],
		);
		const onSiteMidReact = await openedWith(
			{ seniority: "mid", workplace: "on-site", locationId: smouha.id },
			[react.id],
		);
		const contractJunior = await openedWith(
			{ seniority: "junior", employmentType: "contract", locationId: cairo.id },
			[react.id, typescript.id],
		);
		return {
			places: { nasrCity, cairo, smouha },
			jobs: { remoteSeniorGo, onSiteMidReact, contractJunior },
		};
	}

	// Published once, for every test below.
	const published = publishThree();
	type Published = Awaited<typeof published>;
	type Name = keyof Published["jobs"];

	// Which of the three jobs the filters keep, by name, in the openings' order (latest first).
	// The filters may use the three jobs' places. Other tests publish jobs too, so the listing
	// starts at the latest of the three and is checked only for them.
	async function kept(
		filtersFor: (places: Published["places"]) => Partial<OpeningFilters>,
	): Promise<Name[]> {
		const { places, jobs: ours } = await published;
		const names = Object.fromEntries(Object.entries(ours).map(([name, job]) => [job.id, name]));
		const page = await jobs.listOpen({
			from: ours.contractJunior.id,
			limit: 1000,
			filters: { ...NO_FILTERS, ...filtersFor(places) },
		});
		return page.jobs.map((job) => names[job.id]).filter((name): name is Name => name !== undefined);
	}

	it("keeps every job with no filters", async () => {
		expect(await kept(() => ({}))).toEqual(["contractJunior", "onSiteMidReact", "remoteSeniorGo"]);
	});

	it("keeps the jobs with any of the values chosen in a filter", async () => {
		expect(await kept(() => ({ seniorities: ["senior"] }))).toEqual(["remoteSeniorGo"]);
		expect(await kept(() => ({ seniorities: ["mid", "senior"] }))).toEqual([
			"onSiteMidReact",
			"remoteSeniorGo",
		]);
		expect(await kept(() => ({ employmentTypes: ["contract", "internship"] }))).toEqual([
			"contractJunior",
		]);
		expect(await kept(() => ({ workplaces: ["remote", "on-site"] }))).toEqual([
			"onSiteMidReact",
			"remoteSeniorGo",
		]);
	});

	it("keeps the jobs asking for any of the skills chosen", async () => {
		expect(await kept(() => ({ skillIds: [go.id] }))).toEqual(["remoteSeniorGo"]);
		expect(await kept(() => ({ skillIds: [react.id] }))).toEqual([
			"contractJunior",
			"onSiteMidReact",
		]);
		expect(await kept(() => ({ skillIds: [go.id, typescript.id] }))).toEqual([
			"contractJunior",
			"remoteSeniorGo",
		]);
	});

	it("keeps a governorate's jobs and its districts', and a district's own", async () => {
		// Cairo keeps the job in Cairo itself and the one in Nasr City, a district of Cairo.
		expect(await kept(({ cairo }) => ({ locationIds: [cairo.id] }))).toEqual([
			"contractJunior",
			"remoteSeniorGo",
		]);
		expect(await kept(({ nasrCity }) => ({ locationIds: [nasrCity.id] }))).toEqual([
			"remoteSeniorGo",
		]);
		expect(
			await kept(({ nasrCity, smouha }) => ({ locationIds: [nasrCity.id, smouha.id] })),
		).toEqual(["onSiteMidReact", "remoteSeniorGo"]);
	});

	it("keeps only the jobs every filter set holds for", async () => {
		expect(await kept(() => ({ skillIds: [react.id], seniorities: ["mid"] }))).toEqual([
			"onSiteMidReact",
		]);
		expect(await kept(() => ({ skillIds: [go.id], workplaces: ["on-site"] }))).toEqual([]);
	});

	/**
	 * A candidate's address can repeat a choice: each of 3 sets 150 times, places and skills at
	 * their most, binds a parameter a set, where one a value would be 3 × 150 + 2 × 10 + 10 = 480.
	 */
	it("keeps the same jobs however many times a value is chosen", async () => {
		expect(
			await kept(({ cairo }) => ({
				seniorities: times(150, () => "senior"),
				employmentTypes: times(150, () => "full-time"),
				workplaces: times(150, () => "remote"),
				locationIds: times(MAX_FILTER_PLACES, () => cairo.id),
				skillIds: times(MAX_FILTER_SKILLS, () => go.id),
			})),
		).toEqual(["remoteSeniorGo"]);
	});

	it("rejects filters that do not parse", async () => {
		const filters = { ...NO_FILTERS, skillIds: ["react"] };
		// @ts-expect-error A bad id, which the model must refuse however it was called.
		await expect(jobs.listOpen({ from: null, limit: 1, filters })).rejects.toThrow();
	});
});

describe("Jobs.ensure", () => {
	it("creates an empty draft with the id on first use, and keeps it after", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const id = newJobId();

		expect(await jobs.ensure(orgId, createdBy, id)).toBe(true);
		await jobs.update(orgId, id, { role: "Designer" });
		expect(await jobs.ensure(orgId, newUserId(), id)).toBe(true);

		expect(await jobs.readOrgJob(orgId, id)).toMatchObject({
			createdBy,
			status: "draft",
			role: "Designer",
		});
	});

	it("is false for another organization's job and for a published one", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);

		expect(await jobs.ensure(newOrgId(), newUserId(), job.id)).toBe(false);
		await jobs.publish(orgId, job.id);
		expect(await jobs.ensure(orgId, newUserId(), job.id)).toBe(false);
	});
});

describe("Jobs.update", () => {
	it("changes only the fields in the patch, and clears fields set to null", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const location = await seededPlace("Smouha");

		await jobs.update(orgId, job.id, {
			role: "Designer",
			workplace: "on-site",
			locationId: location.id,
		});
		const updated = await jobs.update(orgId, job.id, {
			seniority: "junior",
			workplace: "remote",
			locationId: null,
		});

		expect(updated).toMatchObject({
			role: "Designer",
			seniority: "junior",
			workplace: "remote",
			locationId: null,
		});
	});

	it("accepts our locations and the organization's own, not another's", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const own = await locations.add(orgId, "Building 7, Smart Village");
		const other = await locations.add(newOrgId(), "Their office");

		expect(await jobs.update(orgId, job.id, { locationId: own.id })).toMatchObject({
			locationId: own.id,
		});
		expect(await jobs.update(orgId, job.id, { locationId: other.id })).toBeNull();
		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({ locationId: own.id });
	});

	it("accepts a published curated one, not another organization's or a curated draft", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const published = newCuratedAssessment();
		await ours.add([published]);
		const draft = await ours.create({ title: "Unfinished" });
		const other = await assessments.create({
			orgId: newOrgId(),
			createdBy: newUserId(),
			title: "O",
			focus: "O",
		});

		expect(await jobs.update(orgId, job.id, { assessmentId: published.id })).toMatchObject({
			assessmentId: published.id,
		});
		expect(await jobs.update(orgId, job.id, { assessmentId: other.id })).toBeNull();
		expect(await jobs.update(orgId, job.id, { assessmentId: draft.id })).toBeNull();
		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({ assessmentId: published.id });
	});

	it("accepts no draft of our questions", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const draft = await curatedQuestions.create({ title: "Unfinished" });

		expect(await jobs.update(orgId, job.id, { questionId: draft.id })).toBeNull();
	});

	it("accepts our questions and the organization's own copies, not another's", async () => {
		const orgId = newOrgId();
		const other = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const question = await ourQuestion();
		const copy = await companyCopy({ orgId, jobId: (await draftAsking(orgId, question.id)).id });
		const theirs = await companyCopy({
			orgId: other,
			jobId: (await draftAsking(other, question.id)).id,
		});

		expect(await jobs.update(orgId, job.id, { questionId: question.id })).toMatchObject({
			questionId: question.id,
		});
		expect(await jobs.update(orgId, job.id, { questionId: copy.id })).toMatchObject({
			questionId: copy.id,
		});
		expect(await jobs.update(orgId, job.id, { questionId: theirs.id })).toBeNull();
		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({ questionId: copy.id });
	});

	it("returns null for another organization's job and for a published job", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);

		expect(await jobs.update(newOrgId(), job.id, { role: "Hijacked" })).toBeNull();

		await jobs.publish(orgId, job.id);
		expect(await jobs.update(orgId, job.id, { role: "Changed" })).toBeNull();
	});
});

describe("Jobs.setSkills and skills", () => {
	it("stores the skills in order and replaces them as a whole", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());

		expect(await jobs.setSkills(orgId, job.id, [typescript.id, react.id])).toBe(true);
		expect(await jobs.readSkills(job.id)).toEqual([
			{
				id: typescript.id,
				name: { ar: null, en: "TypeScript" },
				iconUrl: "https://cdn.simpleicons.org/typescript",
			},
			{
				id: react.id,
				name: { ar: null, en: "React" },
				iconUrl: "https://cdn.simpleicons.org/react",
			},
		]);

		expect(await jobs.setSkills(orgId, job.id, [go.id])).toBe(true);
		expect(await skillIds(job.id)).toEqual([go.id]);
		expect(await jobs.setSkills(orgId, job.id, [])).toBe(true);
		expect(await skillIds(job.id)).toEqual([]);
	});

	it("keeps a repeated skill once, and leaves out one the organization cannot use", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const own = await skills.add(orgId, "Our internal framework");
		const theirs = await skills.add(newOrgId(), "Their internal framework");

		await jobs.setSkills(orgId, job.id, [own.id, react.id, own.id, theirs.id]);

		expect(await skillIds(job.id)).toEqual([own.id, react.id]);
	});

	it("touches the draft's updated_at", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		await new Promise((resolve) => setTimeout(resolve, 5));

		await jobs.setSkills(orgId, job.id, [react.id]);

		const touched = await jobs.readOrgJob(orgId, job.id);
		expect(touched?.updatedAt).toBeGreaterThan(job.updatedAt);
	});

	it("changes nothing for another organization's job or a published one", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);

		expect(await jobs.setSkills(newOrgId(), job.id, [])).toBe(false);
		await jobs.publish(orgId, job.id);
		expect(await jobs.setSkills(orgId, job.id, [])).toBe(false);
		expect(await skillIds(job.id)).toEqual([react.id, typescript.id]);
	});
});

describe("Jobs.publish", () => {
	it("lists everything an empty draft lacks", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());

		expect(await jobs.publish(orgId, job.id)).toEqual({
			published: false,
			missing: [
				"role",
				"description",
				"seniority",
				"employmentType",
				"workplace",
				"locationId",
				"assessmentId",
				"questionId",
				"skills",
			],
		});
	});

	it("does not require a location for a remote job", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		await jobs.update(orgId, job.id, { workplace: "remote", locationId: null });

		const result = await jobs.publish(orgId, job.id);

		expect(result).toMatchObject({ published: true, job: { workplace: "remote" } });
	});

	it("opens a complete draft to candidates", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		expect(await jobs.readPublishedJob(job.code)).toBeNull();

		const result = await jobs.publish(orgId, job.id);

		expect(result).toMatchObject({ published: true, job: { status: "open", code: job.code } });
		const open = await jobs.readPublishedJob(job.code);
		expect(open?.publishedAt).toBeTypeOf("number");
	});

	it("gives the job a custom copy of a curated one, which our edits never reach", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		const source = job.assessmentId;
		if (source === null) throw new Error("the draft should have an assessment");

		const result = await jobs.publish(orgId, job.id);
		if (!result?.published) throw new Error("the draft should have been published");
		const copyId = result.job.assessmentId;
		await ours.update(source, { title: "Edited by us" });

		expect(copyId).not.toBe(source);
		if (copyId === null) throw new Error("the job should keep an assessment");
		const copy = await assessments.readOrgAssessment(orgId, copyId);
		expect(copy).toMatchObject({
			kind: "custom",
			orgId,
			basedOn: source,
			createdBy: job.createdBy,
		});
		expect(copy?.title).not.toBe("Edited by us");
		expect(copy?.rubric).toEqual((await ours.readCurated(source))?.rubric);
	});

	it("gives the job its own copy of our question, so editing ours never reaches its candidates", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		const question = job.questionId === null ? null : await questions.get(null, job.questionId);
		if (question === null) throw new Error("the draft should ask one of our questions");

		const result = await jobs.publish(orgId, job.id);
		if (!result?.published) throw new Error("the draft should have been published");
		const copyId = result.job.questionId;

		expect(copyId).not.toBe(question.id);
		if (copyId === null) throw new Error("the job should keep a question");
		expect(await questions.get(orgId, copyId)).toMatchObject({
			orgId,
			basedOn: question.id,
			createdBy: job.createdBy,
			statement: question.statement,
			solution: question.solution,
		});
	});

	it("copies one of our questions taken back to a draft since the job chose it", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		if (job.questionId === null) throw new Error("the draft should ask one of our questions");
		await curatedQuestions.unpublish(job.questionId);

		const result = await jobs.publish(orgId, job.id);
		if (!result?.published) throw new Error("the draft should have been published");

		expect(result.job.questionId).not.toBe(job.questionId);
		if (result.job.questionId === null) throw new Error("the job should keep a question");
		expect(await questions.get(orgId, result.job.questionId)).toMatchObject({
			orgId,
			basedOn: job.questionId,
		});
	});

	it("keeps the organization's own question as it is", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		const copy = await companyCopy({ orgId, jobId: job.id });

		expect(await jobs.publish(orgId, job.id)).toMatchObject({ job: { questionId: copy.id } });
	});

	it("keeps a custom assessment, which no admin edits, as it is", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const job = await completeDraft(orgId);
		const own = await assessments.create({ orgId, createdBy, title: "Ours", focus: "Ours" });
		await jobs.update(orgId, job.id, { assessmentId: own.id });
		await assessments.edit({ orgId, jobId: job.id, createdBy, patch: { rubric: ["Tests"] } });

		expect(await jobs.publish(orgId, job.id)).toMatchObject({ job: { assessmentId: own.id } });
	});

	it.each([
		["has none yet", null],
		["grades nothing", []],
	])("requires a check to grade against, when its assessment %s", async (_, rubric) => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const job = await completeDraft(orgId);
		const own = await assessments.create({ orgId, createdBy, title: "Ours", focus: "Ours" });
		await jobs.update(orgId, job.id, { assessmentId: own.id });
		if (rubric !== null)
			await assessments.edit({ orgId, jobId: job.id, createdBy, patch: { rubric } });

		expect(await jobs.publish(orgId, job.id)).toEqual({ published: false, missing: ["rubric"] });
	});

	it("returns null for another organization's job and for a job already published", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);

		expect(await jobs.publish(newOrgId(), job.id)).toBeNull();
		await jobs.publish(orgId, job.id);
		expect(await jobs.publish(orgId, job.id)).toBeNull();
	});

	it("publishes once when two calls race", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);

		const results = await Promise.all([jobs.publish(orgId, job.id), jobs.publish(orgId, job.id)]);

		expect(results.filter((result) => result?.published === true)).toHaveLength(1);
		expect(results.filter((result) => result === null)).toHaveLength(1);
	});
});

describe("Jobs.readOrgJobDetails", () => {
	it("returns the job with its skills, location and assessment focus", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		const assessment = await assessments.create({
			orgId,
			createdBy: newUserId(),
			title: "Frontend take-home",
			focus: "React performance",
		});
		await jobs.update(orgId, job.id, { assessmentId: assessment.id });

		expect(await jobs.readOrgJobDetails(orgId, job.id)).toMatchObject({
			id: job.id,
			role: "Senior Frontend Engineer",
			skills: [{ id: react.id }, { id: typescript.id }],
			location: {
				name: { ar: "القاهرة الجديدة", en: "New Cairo" },
				parent: { name: { ar: "القاهرة", en: "Cairo" } },
			},
			assessmentFocus: "React performance",
		});
	});

	it("returns nothing for what an empty draft has not decided", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());

		expect(await jobs.readOrgJobDetails(orgId, job.id)).toMatchObject({
			skills: [],
			location: null,
			assessmentFocus: null,
		});
	});

	it("returns null for another organization's job", async () => {
		const job = await jobs.create(newOrgId(), newUserId());

		expect(await jobs.readOrgJobDetails(newOrgId(), job.id)).toBeNull();
	});
});

describe("Jobs.saveDraft", async () => {
	const maadi = await seededPlace("Maadi");

	// A whole draft, as the recruiter's form saves it.
	function draftOf(overrides: Partial<Draft> = {}): Draft {
		return {
			role: "Senior Backend Engineer",
			description: "Build our hiring engine.",
			seniority: "senior",
			employmentType: "full-time",
			workplace: "hybrid",
			locationId: maadi.id,
			skillIds: [go.id, typescript.id],
			...overrides,
		};
	}

	// Saves a draft of the organization's job as one of its recruiters.
	function save(orgId: OrgId, id: JobId, draft: Draft): Promise<boolean> {
		return jobs.saveDraft({ orgId, createdBy: newUserId(), id, draft });
	}

	it("saves every part of the draft", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());

		expect(await save(orgId, job.id, draftOf())).toBe(true);

		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({
			role: "Senior Backend Engineer",
			description: "Build our hiring engine.",
			seniority: "senior",
			employmentType: "full-time",
			workplace: "hybrid",
			locationId: maadi.id,
		});
		expect(await skillIds(job.id)).toEqual([go.id, typescript.id]);
	});

	it("creates the job on its first save", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const id = newJobId();

		expect(await jobs.saveDraft({ orgId, createdBy, id, draft: draftOf() })).toBe(true);

		expect(await jobs.readOrgJob(orgId, id)).toMatchObject({
			createdBy,
			status: "draft",
			role: "Senior Backend Engineer",
		});
		expect(await skillIds(id)).toEqual([go.id, typescript.id]);
	});

	it("leaves the job's assessment as it is", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const curated = newCuratedAssessment();
		await ours.add([curated]);
		await jobs.update(orgId, job.id, { assessmentId: curated.id });

		await save(orgId, job.id, draftOf());

		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({ assessmentId: curated.id });
	});

	it("clears what the draft leaves undecided", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		await save(orgId, job.id, draftOf());

		await save(
			orgId,
			job.id,
			draftOf({ role: null, workplace: "remote", locationId: null, skillIds: [] }),
		);

		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({
			role: null,
			workplace: "remote",
			locationId: null,
		});
		expect(await skillIds(job.id)).toEqual([]);
	});

	it("leaves out a location the organization cannot use", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const theirs = await locations.add(newOrgId(), "Their office");

		expect(await save(orgId, job.id, draftOf({ locationId: theirs.id }))).toBe(true);

		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({
			role: "Senior Backend Engineer",
			locationId: null,
		});
	});

	it("changes nothing for another organization's job or a published one", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		const draft = draftOf({ role: "Hijacked", skillIds: [go.id] });

		expect(await save(newOrgId(), job.id, draft)).toBe(false);
		await jobs.publish(orgId, job.id);
		expect(await save(orgId, job.id, draft)).toBe(false);

		expect(await jobs.readOrgJob(orgId, job.id)).toMatchObject({
			role: "Senior Frontend Engineer",
		});
		expect(await skillIds(job.id)).toEqual([react.id, typescript.id]);
	});
});

describe("Jobs.close", () => {
	it("closes an open job, and only an open one", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);

		expect(await jobs.close(orgId, job.id)).toBeNull();

		await jobs.publish(orgId, job.id);
		const closed = await jobs.close(orgId, job.id);

		expect(closed).toMatchObject({ status: "closed", code: job.code });
		expect(closed?.closedAt).toBeTypeOf("number");
		// Its link still leads to it, to say it is closed.
		expect(await jobs.readPublishedJob(job.code)).toMatchObject({ status: "closed" });
	});
});
