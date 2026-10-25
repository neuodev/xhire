import { env } from "cloudflare:workers";
import { curated, draftUsing } from "@test/assessments";
import { newOrgId } from "@test/fixtures";
import { job } from "@test/seed";
import type { OrgId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";

/**
 * migrations/0040_assessment_drafts.sql: a job published before it still uses one of ours, as
 * production held them. The setup already applied it to an empty database, so each test publishes
 * a job the old way, past Jobs.publish's copy, and runs it again.
 */

const assessments = new Assessments();
const jobs = new Jobs();

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0040_assessment_drafts.sql";

/** Runs the migration's statements against the test database. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/** A job of the organization's, opened with one of ours as it was before publishing copied it. */
async function publishedTheOldWay(orgId: OrgId, assessmentId: string) {
	const draft = await job(orgId, { publish: false });
	await db
		.updateTable("jobs")
		.set({ status: "open", publishedAt: Date.now(), assessmentId })
		.where("id", "=", draft.id)
		.execute();
	return draft;
}

describe("0040_assessment_drafts", () => {
	it("gives each published job its own copy of ours, and leaves drafts and ours as they are", async () => {
		const orgId = newOrgId();
		const source = await curated();
		const open = await publishedTheOldWay(orgId, source.id);
		const draft = await draftUsing(orgId, source.id);

		await migrate();

		const opened = await jobs.get(orgId, open.id);
		const copyId = opened?.assessmentId;
		if (copyId === undefined || copyId === null)
			throw new Error("the job should keep an assessment");
		expect(copyId).not.toBe(source.id);
		expect(await assessments.get(orgId, copyId)).toMatchObject({
			orgId,
			createdBy: open.createdBy,
			basedOn: source.id,
			status: null,
			title: source.title,
			rubric: source.rubric,
		});
		expect(await jobs.get(orgId, draft.id)).toMatchObject({ assessmentId: source.id });
		expect(await assessments.get(orgId, source.id)).toMatchObject({ status: "published" });
	});
});
