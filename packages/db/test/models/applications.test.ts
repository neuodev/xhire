import { newOrgId, newSha256, newUserId } from "@test/fixtures";
import type { OrgId, UserId } from "@xhire/common";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { Applications } from "@/models/applications";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";
import { MAX_MONTHLY_SALARY, type Salary } from "@/schemas/applications";
import type { Cv } from "@/schemas/cvs";
import type { Job } from "@/schemas/jobs";

// The salary these tests apply with, unless they say otherwise.
const salary: Salary = { salaryMin: 20000, salaryMax: 30000 };

const applications = new Applications();
const candidates = new Candidates();
const cvs = new Cvs();
const jobs = new Jobs();
const locations = new Locations();
const skills = new Skills();

// An onboarded candidate and the CV they onboarded with.
async function candidate(): Promise<{ userId: UserId; cv: Cv }> {
	const place = await locations.find(null, "Maadi");
	if (place === null) throw new Error("Maadi should be seeded");
	const userId = newUserId();
	const saved = await candidates.onboard({
		userId,
		profile: {
			phone: "+201001234567",
			locationId: place.id,
			github: null,
			linkedin: null,
			portfolio: null,
			experienceYears: 3,
		},
		skillIds: [],
		cv: { key: `cvs/${userId}/first.pdf`, name: "Sara.pdf", size: 1000, sha256: newSha256() },
	});
	if (saved.cv === null) throw new Error("onboarding should add the CV");
	return { userId, cv: saved.cv };
}

// A complete job, published unless asked to stay a draft.
async function job(orgId: OrgId, { publish = true } = {}): Promise<Job> {
	const draft = await jobs.create(orgId, newUserId());
	const [place, react] = await Promise.all([
		locations.find(orgId, "New Cairo"),
		skills.find(orgId, "React"),
	]);
	if (place === null || react === null) throw new Error("New Cairo and React should be seeded");
	await jobs.setSkills(orgId, draft.id, [react.id]);
	await jobs.update(orgId, draft.id, {
		role: "Frontend Engineer",
		description: "Build our dashboard.",
		seniority: "mid",
		employmentType: "full-time",
		workplace: "hybrid",
		locationId: place.id,
	});
	if (!publish) return draft;
	const result = await jobs.publish(orgId, draft.id);
	if (result?.published !== true) throw new Error("the job should have been published");
	return result.job;
}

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

	it("keeps the first application, its CV and its salary, when applying again", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const first = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
		const other = await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Sara - Frontend.pdf", size: 1000, sha256: newSha256() },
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

	it("applies nothing to a draft or a closed job", async () => {
		const { userId, cv } = await candidate();
		const orgId = newOrgId();
		const draft = await job(orgId, { publish: false });
		const closed = await job(orgId);
		await jobs.close(orgId, closed.id);

		expect(await applications.apply({ userId, jobId: draft.id, cvId: cv.id, salary })).toBeNull();
		expect(await applications.apply({ userId, jobId: closed.id, cvId: cv.id, salary })).toBeNull();
	});

	it("applies nothing with someone else's CV, or one the candidate removed", async () => {
		const { userId, cv } = await candidate();
		const someone = await candidate();
		const open = await job(newOrgId());

		expect(
			await applications.apply({ userId, jobId: open.id, cvId: someone.cv.id, salary }),
		).toBeNull();

		const kept = await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Sara - Frontend.pdf", size: 1000, sha256: newSha256() },
		});
		if (kept === null) throw new Error("a new file should be added");
		await cvs.remove(userId, cv.id);
		expect(await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary })).toBeNull();
	});

	it("keeps the CV it was sent with when the candidate removes it from their list", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Sara - Frontend.pdf", size: 1000, sha256: newSha256() },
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

		expect(list.map((application) => application.jobId)).toEqual([second.id, first.id]);
		expect(list.at(1)).toMatchObject({
			...applied,
			cvName: "Sara.pdf",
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

	it("views one of the candidate's applications, never someone else's", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
		if (applied === null) throw new Error("the candidate should have applied");

		expect(await applications.view(userId, applied.id)).toMatchObject({
			id: applied.id,
			job: { code: open.code },
		});
		expect(await applications.view((await candidate()).userId, applied.id)).toBeNull();
		expect(await applications.view(userId, crypto.randomUUID())).toBeNull();
	});
});

describe("Applications.get", () => {
	it("returns null before the candidate applies", async () => {
		const { userId } = await candidate();
		const open = await job(newOrgId());

		expect(await applications.get(userId, open.id)).toBeNull();
	});
});

// The table's own checks, written to directly, past the model.
describe("the applications table", () => {
	it("refuses a row without a salary", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());

		const insert = sql`INSERT INTO applications (id, job_id, user_id, cv_id, created_at)
			VALUES (${crypto.randomUUID()}, ${open.id}, ${userId}, ${cv.id}, ${Date.now()})`;

		await expect(insert.execute(db)).rejects.toThrow(/NOT NULL/);
	});

	it("refuses a maximum below the minimum, and a salary of zero", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const insert = (range: Salary) =>
			db
				.insertInto("applications")
				.values({
					id: crypto.randomUUID(),
					jobId: open.id,
					userId,
					cvId: cv.id,
					...range,
					createdAt: Date.now(),
				})
				.execute();

		await expect(insert({ salaryMin: 30000, salaryMax: 20000 })).rejects.toThrow(/CHECK/);
		await expect(insert({ salaryMin: 0, salaryMax: 20000 })).rejects.toThrow(/CHECK/);
	});
});
