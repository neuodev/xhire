import { env } from "cloudflare:workers";
import { curated, customCopy, draftUsing, publishedUsing } from "@test/assessments";
import { newOrgId } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";

/**
 * migrations/0043_assessment_kinds.sql: assessments told apart by org_id become kinds, and their
 * times whole hours. The setup already applied it to an empty database, so each test stores rows
 * as production held them before it, drops the index it adds, and runs it again.
 */

const assessments = new Assessments();
const jobs = new Jobs();

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0043_assessment_kinds.sql";

/** Runs the migration's statements against the test database, without the index it adds to jobs. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.prepare("DROP INDEX jobs_assessment").run();
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/** Stores a time as it was before 0043 allowed only whole hours, past the table's CHECK. */
async function storeOldTime(id: string, durationMinutes: number) {
	await env.DB.prepare("PRAGMA ignore_check_constraints = ON").run();
	await db.updateTable("assessments").set({ durationMinutes }).where("id", "=", id).execute();
	await env.DB.prepare("PRAGMA ignore_check_constraints = OFF").run();
}

describe("0043_assessment_kinds", () => {
	it("makes one with no organization curated, the rest custom, keeping jobs' links", async () => {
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

	it("rounds a time up to whole hours, cut at 20, and keeps a whole one", async () => {
		/** Each time as stored, then as the migration leaves it, in minutes. */
		const times = [
			{ before: 30, after: 60 },
			{ before: 240, after: 240 },
			{ before: 270, after: 300 },
			{ before: 2790, after: 1200 },
		];
		const stored = await Promise.all(
			times.map(async (time) => ({ ...time, id: (await curated()).id })),
		);
		for (const { id, before } of stored) await storeOldTime(id, before);

		await migrate();

		for (const { id, after } of stored)
			expect(await assessments.curated.readCurated(id)).toMatchObject({ durationMinutes: after });
	});
});
