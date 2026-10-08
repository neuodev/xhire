import { newOrgId, newSha256, newUserId } from "@test/fixtures";
import type { OrgId, UserId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { Applications } from "@/models/applications";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";
import type { Cv } from "@/schemas/cvs";
import type { Job } from "@/schemas/jobs";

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

		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id });

		expect(applied).toMatchObject({ userId, jobId: open.id, cvId: cv.id });
		expect(await applications.get(userId, open.id)).toEqual(applied);
	});

	it("keeps the first application, and its CV, when applying again", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		const first = await applications.apply({ userId, jobId: open.id, cvId: cv.id });
		const other = await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Sara - Frontend.pdf", size: 1000, sha256: newSha256() },
		});
		if (other === null) throw new Error("a new file should be added");

		expect(await applications.apply({ userId, jobId: open.id, cvId: other.id })).toEqual(first);
	});

	it("applies nothing to a draft or a closed job", async () => {
		const { userId, cv } = await candidate();
		const orgId = newOrgId();
		const draft = await job(orgId, { publish: false });
		const closed = await job(orgId);
		await jobs.close(orgId, closed.id);

		expect(await applications.apply({ userId, jobId: draft.id, cvId: cv.id })).toBeNull();
		expect(await applications.apply({ userId, jobId: closed.id, cvId: cv.id })).toBeNull();
	});

	it("applies nothing with someone else's CV, or one the candidate removed", async () => {
		const { userId, cv } = await candidate();
		const someone = await candidate();
		const open = await job(newOrgId());

		expect(await applications.apply({ userId, jobId: open.id, cvId: someone.cv.id })).toBeNull();

		const kept = await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Sara - Frontend.pdf", size: 1000, sha256: newSha256() },
		});
		if (kept === null) throw new Error("a new file should be added");
		await cvs.remove(userId, cv.id);
		expect(await applications.apply({ userId, jobId: open.id, cvId: cv.id })).toBeNull();
	});

	it("keeps the CV it was sent with when the candidate removes it from their list", async () => {
		const { userId, cv } = await candidate();
		const open = await job(newOrgId());
		await cvs.add({
			userId,
			key: `cvs/${userId}/second.pdf`,
			file: { name: "Sara - Frontend.pdf", size: 1000, sha256: newSha256() },
		});
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id });

		await cvs.remove(userId, cv.id);

		expect(await applications.get(userId, open.id)).toEqual(applied);
		expect((await cvs.list(userId)).map(({ id }) => id)).not.toContain(cv.id);
	});
});

describe("Applications.list and view", () => {
	it("lists the candidate's applications with their jobs and CVs, latest first", async () => {
		const { userId, cv } = await candidate();
		const [first, second] = [await job(newOrgId()), await job(newOrgId())];
		const applied = await applications.apply({ userId, jobId: first.id, cvId: cv.id });
		await new Promise((resolve) => setTimeout(resolve, 5));
		await applications.apply({ userId, jobId: second.id, cvId: cv.id });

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
		const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id });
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
