import { newOrgId, newUserId } from "@test/fixtures";
import type { OrgId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";
import type { Draft, Job } from "@/schemas/jobs";
import type { Location } from "@/schemas/locations";
import type { Skill } from "@/schemas/skills";

const jobs = new Jobs();
const assessments = new Assessments();
const locations = new Locations();
const skills = new Skills();

// A place from our seeded list.
async function seededPlace(name: string): Promise<Location> {
	const location = await locations.find(newOrgId(), name);
	if (location === null) throw new Error(`${name} should be seeded`);
	return location;
}

// A skill from our catalogue.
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

// A draft with every field and skill filled in, ready to publish.
async function completeDraft(orgId: OrgId): Promise<Job> {
	const job = await jobs.create(orgId, newUserId());
	const location = await seededPlace("New Cairo");
	await jobs.setSkills(orgId, job.id, [react.id, typescript.id]);
	const updated = await jobs.update(orgId, job.id, {
		role: "Senior Frontend Engineer",
		description: "Build our hiring dashboard.",
		seniority: "senior",
		employmentType: "full-time",
		workplace: "hybrid",
		locationId: location.id,
	});
	if (updated === null) throw new Error("the draft should have been updated");
	return updated;
}

// The ids of a job's skills, in order.
async function skillIds(jobId: string): Promise<string[]> {
	return (await jobs.skills(jobId)).map((skill) => skill.id);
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
		expect(await jobs.get(orgId, job.id)).toEqual(job);
	});

	it("scopes jobs to their organization", async () => {
		const job = await jobs.create(newOrgId(), newUserId());

		expect(await jobs.get(newOrgId(), job.id)).toBeNull();
	});

	it("lists the organization's jobs, newest first", async () => {
		const orgId = newOrgId();
		const first = await jobs.create(orgId, newUserId());
		const second = await jobs.create(orgId, newUserId());
		await jobs.create(newOrgId(), newUserId());

		const listed = await jobs.list(orgId);
		expect(listed.map((job) => job.id)).toEqual([second.id, first.id]);
	});
});

describe("Jobs.ensure", () => {
	it("creates an empty draft with the id on first use, and keeps it after", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const id = crypto.randomUUID();

		expect(await jobs.ensure(orgId, createdBy, id)).toBe(true);
		await jobs.update(orgId, id, { role: "Designer" });
		expect(await jobs.ensure(orgId, newUserId(), id)).toBe(true);

		expect(await jobs.get(orgId, id)).toMatchObject({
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
		expect(await jobs.get(orgId, job.id)).toMatchObject({ locationId: own.id });
	});

	it("accepts the organization's own and library assessments, not another's", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const library = await assessments.create({ source: "library", title: "L", focus: "L" });
		const other = await assessments.create({
			source: "generated",
			orgId: newOrgId(),
			title: "O",
			focus: "O",
		});

		expect(await jobs.update(orgId, job.id, { assessmentId: library.id })).toMatchObject({
			assessmentId: library.id,
		});
		expect(await jobs.update(orgId, job.id, { assessmentId: other.id })).toBeNull();
		expect(await jobs.get(orgId, job.id)).toMatchObject({ assessmentId: library.id });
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
		expect(await jobs.skills(job.id)).toEqual([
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

		const touched = await jobs.get(orgId, job.id);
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

	it("opens a complete draft to candidates, with no assessment needed", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		expect(await jobs.getOpen(job.id)).toBeNull();

		const result = await jobs.publish(orgId, job.id);

		expect(result).toMatchObject({ published: true, job: { status: "open", assessmentId: null } });
		const open = await jobs.getOpen(job.id);
		expect(open?.publishedAt).toBeTypeOf("number");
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

describe("Jobs.details", () => {
	it("returns the job with its skills, location and assessment focus", async () => {
		const orgId = newOrgId();
		const job = await completeDraft(orgId);
		const assessment = await assessments.create({
			source: "generated",
			orgId,
			title: "Frontend take-home",
			focus: "React performance",
		});
		await jobs.update(orgId, job.id, { assessmentId: assessment.id });

		expect(await jobs.details(orgId, job.id)).toMatchObject({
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

		expect(await jobs.details(orgId, job.id)).toMatchObject({
			skills: [],
			location: null,
			assessmentFocus: null,
		});
	});

	it("returns null for another organization's job", async () => {
		const job = await jobs.create(newOrgId(), newUserId());

		expect(await jobs.details(newOrgId(), job.id)).toBeNull();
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
	function save(orgId: OrgId, id: string, draft: Draft): Promise<boolean> {
		return jobs.saveDraft({ orgId, createdBy: newUserId(), id, draft });
	}

	it("saves every part of the draft", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());

		expect(await save(orgId, job.id, draftOf())).toBe(true);

		expect(await jobs.get(orgId, job.id)).toMatchObject({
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
		const id = crypto.randomUUID();

		expect(await jobs.saveDraft({ orgId, createdBy, id, draft: draftOf() })).toBe(true);

		expect(await jobs.get(orgId, id)).toMatchObject({
			createdBy,
			status: "draft",
			role: "Senior Backend Engineer",
		});
		expect(await skillIds(id)).toEqual([go.id, typescript.id]);
	});

	it("leaves the job's assessment as it is", async () => {
		const orgId = newOrgId();
		const job = await jobs.create(orgId, newUserId());
		const library = await assessments.create({ source: "library", title: "L", focus: "L" });
		await jobs.update(orgId, job.id, { assessmentId: library.id });

		await save(orgId, job.id, draftOf());

		expect(await jobs.get(orgId, job.id)).toMatchObject({ assessmentId: library.id });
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

		expect(await jobs.get(orgId, job.id)).toMatchObject({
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

		expect(await jobs.get(orgId, job.id)).toMatchObject({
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

		expect(await jobs.get(orgId, job.id)).toMatchObject({ role: "Senior Frontend Engineer" });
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

		expect(closed).toMatchObject({ status: "closed" });
		expect(closed?.closedAt).toBeTypeOf("number");
		expect(await jobs.getOpen(job.id)).toBeNull();
	});
});
