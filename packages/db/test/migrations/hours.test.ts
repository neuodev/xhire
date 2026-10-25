import { env } from "cloudflare:workers";
import { newCuratedAssessment } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { Curated } from "@/models/assessments/curated";

/**
 * migrations/0042_whole_hours.sql: times stored before it, in half hours and past 20 hours, as
 * production held them. The setup already applied it to an empty database, so each test stores
 * them the old way and runs it again.
 */

const curated = new Curated();

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0042_whole_hours.sql";

/** Runs the migration's statements against the test database. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

describe("0042_whole_hours", () => {
	it("rounds a time up to whole hours, cut at 20, and keeps a whole one", async () => {
		/** Each time as stored, then as the migration leaves it, in minutes. */
		const times = [
			[30, 60],
			[240, 240],
			[270, 300],
			[2790, 1200],
		];
		const stored = times.map(([before, after]) => ({
			assessment: { ...newCuratedAssessment(), durationMinutes: before },
			after,
		}));
		await curated.add(stored.map(({ assessment }) => assessment));

		await migrate();

		for (const { assessment, after } of stored)
			expect(await curated.get(assessment.id)).toMatchObject({ durationMinutes: after });
	});
});
