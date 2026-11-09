import { env } from "cloudflare:workers";
import { curated, customCopy, draftUsing, publishedUsing } from "@test/assessments";
import { newOrgId } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";

/**
 * migrations/0052_assessment_sources.sql: a curated assessment's folder no longer needs a url, and
 * the table's rules move to the code. The setup already applied it to an empty database, so the
 * test stores rows and runs it again.
 */

/** The model holding the assessments. */
const assessments = new Assessments();
/** The model holding the jobs that use them. */
const jobs = new Jobs();

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0052_assessment_sources.sql";

/** Runs the migration's statements against the test database. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

describe("0052_assessment_sources", () => {
	it("keeps every assessment and job's link", async () => {
		const orgId = newOrgId();
		const source = await curated();
		const draft = await draftUsing(orgId, source.id);
		const copy = await customCopy({ orgId, jobId: (await draftUsing(orgId, source.id)).id });
		const open = await publishedUsing(orgId, copy.id);

		await migrate();

		expect(await assessments.readOrgAssessment(orgId, source.id)).toMatchObject({
			kind: "curated",
		});
		expect(await assessments.readOrgAssessment(orgId, copy.id)).toMatchObject({
			kind: "custom",
			basedOn: source.id,
		});
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ assessmentId: source.id });
		expect(await jobs.readOrgJob(orgId, open.id)).toMatchObject({ assessmentId: copy.id });
	});

	it("leaves the table's rules to the code", async () => {
		await migrate();

		/** A custom one with no owner, and a time not in whole hours, both once refused by CHECKs. */
		const now = Date.now();
		const row = db.insertInto("assessments").values({
			id: crypto.randomUUID(),
			kind: "custom",
			title: "Quiz",
			focus: "SQL",
			durationMinutes: 90,
			tags: "[]",
			rubric: "[]",
			createdAt: now,
			updatedAt: now,
		});

		await expect(row.execute()).resolves.toBeDefined();
	});
});
