import { newCuratedAssessment, newOrgId } from "@test/fixtures";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { Assessments } from "@/models/assessments";

const assessments = new Assessments();

describe("Assessments.create", () => {
	it("creates a generated assessment owned by the organization", async () => {
		const orgId = newOrgId();
		const assessment = await assessments.create({
			orgId,
			title: "Backend take-home",
			focus: "Go concurrency and API design",
		});

		expect(assessment).toMatchObject({
			orgId,
			url: null,
			title: "Backend take-home",
			focus: "Go concurrency and API design",
			instructions: null,
			durationMinutes: null,
		});
		expect(assessment.createdAt).toBe(assessment.updatedAt);
	});

	it("rejects a non-positive duration", async () => {
		await expect(
			assessments.create({ orgId: newOrgId(), title: "Quiz", focus: "SQL", durationMinutes: 0 }),
		).rejects.toThrow(/CHECK constraint failed/);
	});
});

describe("Assessments.get and list", () => {
	it("shows an organization its own assessments and the curated ones, never another's", async () => {
		const mine = newOrgId();
		const own = await assessments.create({ orgId: mine, title: "Own", focus: "Own focus" });
		const curated = newCuratedAssessment();
		await assessments.upsertCurated([curated]);
		const other = await assessments.create({
			orgId: newOrgId(),
			title: "Other",
			focus: "Other focus",
		});

		expect(await assessments.get(mine, own.id)).toEqual(own);
		expect(await assessments.get(mine, curated.id)).toMatchObject({ id: curated.id });
		expect(await assessments.get(mine, other.id)).toBeNull();

		const listed = await assessments.list(mine);
		expect(listed.map((assessment) => assessment.id)).toContain(own.id);
		expect(listed.map((assessment) => assessment.id)).toContain(curated.id);
		expect(listed.map((assessment) => assessment.id)).not.toContain(other.id);
	});

	it("lists newest first", async () => {
		const orgId = newOrgId();
		const first = await assessments.create({ orgId, title: "First", focus: "First" });
		const second = await assessments.create({ orgId, title: "Second", focus: "Second" });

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

	it("returns null for a curated assessment and another organization's", async () => {
		const orgId = newOrgId();
		const curated = newCuratedAssessment();
		await assessments.upsertCurated([curated]);
		const other = await assessments.create({ orgId: newOrgId(), title: "Other", focus: "Other" });

		expect(await assessments.update(orgId, curated.id, { title: "Mine now" })).toBeNull();
		expect(await assessments.update(orgId, other.id, { title: "Mine now" })).toBeNull();
	});
});

describe("Assessments.upsertCurated", () => {
	it("adds assessments every organization sees", async () => {
		const curated = newCuratedAssessment();
		await assessments.upsertCurated([curated]);

		expect(await assessments.get(newOrgId(), curated.id)).toMatchObject({
			...curated,
			orgId: null,
		});
	});

	it("updates an assessment indexed before, keeping its createdAt", async () => {
		const curated = newCuratedAssessment();
		await assessments.upsertCurated([curated]);
		const orgId = newOrgId();
		const first = await assessments.get(orgId, curated.id);

		await assessments.upsertCurated([{ ...curated, quality: 5, tags: ["money"] }]);

		expect(await assessments.get(orgId, curated.id)).toMatchObject({
			quality: 5,
			tags: ["money"],
			createdAt: first?.createdAt,
		});
	});

	it("never overwrites an organization's assessment with the same id", async () => {
		const orgId = newOrgId();
		const own = await assessments.create({ orgId, title: "Own", focus: "Own" });

		await assessments.upsertCurated([{ ...newCuratedAssessment(), id: own.id }]);

		expect(await assessments.get(orgId, own.id)).toEqual(own);
	});

	it("indexes nothing for no assessments", async () => {
		await expect(assessments.upsertCurated([])).resolves.toBeUndefined();
	});

	it("keeps each kind to its own columns", async () => {
		const now = Date.now();
		const row = { title: "Quiz", focus: "SQL", createdAt: now, updatedAt: now };
		const insert = (columns: { orgId?: string; url?: string; quality?: number }) =>
			db.insertInto("assessments").values({ ...row, ...columns, id: crypto.randomUUID() });

		await expect(insert({ url: "https://github.com/acme/quiz" }).execute()).rejects.toThrow(
			/CHECK constraint failed/,
		);
		await expect(insert({ orgId: newOrgId(), quality: 4 }).execute()).rejects.toThrow(
			/CHECK constraint failed/,
		);
		await expect(
			insert({ orgId: newOrgId(), url: "https://github.com/acme/quiz" }).execute(),
		).rejects.toThrow(/CHECK constraint failed/);
	});
});
