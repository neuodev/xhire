import { env } from "cloudflare:workers";
import { newOrgId } from "@test/fixtures";
import { companyCopy, draftAsking } from "@test/questions";
import { ourQuestion } from "@test/seed";
import { describe, expect, it } from "vitest";

import { Jobs } from "@/models/jobs";
import { Questions } from "@/models/questions";

/**
 * migrations/0044_question_drafts.sql: ours become published, companies' copies stay as they
 * are, and every job keeps its question. The setup already applied it to an empty database, so
 * each test writes what production held and runs it again.
 */

const jobs = new Jobs();
const questions = new Questions();

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0044_question_drafts.sql";

/** Runs the migration's statements against the test database. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

describe("0044_question_drafts", () => {
	it("publishes ours, keeps companies' copies as they are, and every job's question", async () => {
		const orgId = newOrgId();
		const ours = await ourQuestion();
		const asking = await draftAsking(orgId, ours.id);
		const copying = await draftAsking(orgId, ours.id);
		const copy = await companyCopy({ orgId, jobId: copying.id });

		await migrate();

		expect(await questions.get(orgId, ours.id)).toEqual({ ...ours, status: "published" });
		expect(await questions.get(orgId, copy.id)).toEqual(copy);
		expect(await jobs.readOrgJob(orgId, asking.id)).toMatchObject({ questionId: ours.id });
		expect(await jobs.readOrgJob(orgId, copying.id)).toMatchObject({ questionId: copy.id });
	});
});
