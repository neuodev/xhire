import { newOrgId } from "@test/fixtures";
import { describe, expect, it } from "vitest";
import { Assessments } from "@/models/assessments";

const assessments = new Assessments();

describe("Assessments.create", () => {
	it("creates a generated assessment owned by the organization", async () => {
		const orgId = newOrgId();
		const assessment = await assessments.create({
			source: "generated",
			orgId,
			title: "Backend take-home",
			focus: "Go concurrency and API design",
		});

		expect(assessment).toMatchObject({
			source: "generated",
			orgId,
			title: "Backend take-home",
			focus: "Go concurrency and API design",
			instructions: null,
			durationMinutes: null,
			provider: null,
			providerAssessmentId: null,
		});
		expect(assessment.createdAt).toBe(assessment.updatedAt);
	});

	it("creates a library assessment with no owner", async () => {
		const assessment = await assessments.create({
			source: "library",
			title: "React fundamentals",
			focus: "Components, state and effects",
			instructions: "Build a searchable list.",
			durationMinutes: 90,
		});

		expect(assessment).toMatchObject({
			source: "library",
			orgId: null,
			instructions: "Build a searchable list.",
			durationMinutes: 90,
		});
	});

	it("creates an external assessment with its provider", async () => {
		const orgId = newOrgId();
		const assessment = await assessments.create({
			source: "external",
			orgId,
			title: "Algorithms",
			focus: "Data structures",
			provider: "hackerrank",
			providerAssessmentId: "hr-123",
		});

		expect(assessment).toMatchObject({
			source: "external",
			orgId,
			provider: "hackerrank",
			providerAssessmentId: "hr-123",
		});
	});

	it("rejects a non-positive duration", async () => {
		await expect(
			assessments.create({
				source: "generated",
				orgId: newOrgId(),
				title: "Quiz",
				focus: "SQL",
				durationMinutes: 0,
			}),
		).rejects.toThrow(/CHECK constraint failed/);
	});
});

describe("Assessments.get and list", () => {
	it("shows an organization its own assessments and the library, never another's", async () => {
		const mine = newOrgId();
		const theirs = newOrgId();
		const own = await assessments.create({
			source: "generated",
			orgId: mine,
			title: "Own",
			focus: "Own focus",
		});
		const library = await assessments.create({
			source: "library",
			title: "Library",
			focus: "Shared focus",
		});
		const other = await assessments.create({
			source: "generated",
			orgId: theirs,
			title: "Other",
			focus: "Other focus",
		});

		expect(await assessments.get(mine, own.id)).toEqual(own);
		expect(await assessments.get(mine, library.id)).toEqual(library);
		expect(await assessments.get(mine, other.id)).toBeNull();

		const listed = await assessments.list(mine);
		expect(listed.map((assessment) => assessment.id)).toContain(own.id);
		expect(listed.map((assessment) => assessment.id)).toContain(library.id);
		expect(listed.map((assessment) => assessment.id)).not.toContain(other.id);
	});

	it("lists newest first", async () => {
		const orgId = newOrgId();
		const first = await assessments.create({
			source: "generated",
			orgId,
			title: "First",
			focus: "First",
		});
		const second = await assessments.create({
			source: "generated",
			orgId,
			title: "Second",
			focus: "Second",
		});

		const owned = (await assessments.list(orgId)).filter(
			(assessment) => assessment.orgId === orgId,
		);
		expect(owned.map((assessment) => assessment.id)).toEqual([second.id, first.id]);
	});
});

describe("Assessments.update", () => {
	it("changes only the fields in the patch, and clears fields set to null", async () => {
		const orgId = newOrgId();
		const assessment = await assessments.create({
			source: "generated",
			orgId,
			title: "Draft",
			focus: "Focus",
			instructions: "Old instructions",
			durationMinutes: 60,
		});

		const updated = await assessments.update(orgId, assessment.id, {
			title: "Final",
			instructions: null,
		});

		expect(updated).toMatchObject({
			title: "Final",
			focus: "Focus",
			instructions: null,
			durationMinutes: 60,
		});
	});

	it("returns null for the library and for another organization's assessment", async () => {
		const orgId = newOrgId();
		const library = await assessments.create({
			source: "library",
			title: "Library",
			focus: "Shared",
		});
		const other = await assessments.create({
			source: "generated",
			orgId: newOrgId(),
			title: "Other",
			focus: "Other",
		});

		expect(await assessments.update(orgId, library.id, { title: "Mine now" })).toBeNull();
		expect(await assessments.update(orgId, other.id, { title: "Mine now" })).toBeNull();
	});
});
