import { newOrgId, newSha256 } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { Applications } from "@/models/applications";
import { Cvs } from "@/models/cvs";
import { Jobs } from "@/models/jobs";
import { MAX_MONTHLY_SALARY, type Salary } from "@/schemas/applications";

/** The salary these tests apply with, unless they say otherwise. */
const salary: Salary = { salaryMin: 20000, salaryMax: 30000 };

const applications = new Applications();
const cvs = new Cvs();
const jobs = new Jobs();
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

describe("Applications.byId", () => {
	it("returns any application by its id, and null for an unknown one", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
		if (applied === null) throw new Error("the candidate should have applied");

		expect(await applications.byId(applied.id)).toEqual(applied);
		expect(await applications.byId(crypto.randomUUID())).toBeNull();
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
