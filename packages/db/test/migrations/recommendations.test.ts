import { env } from "cloudflare:workers";
import { application } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Screenings } from "@/models/screenings";

/**
 * migrations/0029_recommendation_answers.sql: a LinkedIn report stored before it moves each
 * recommendation's two answers beside it. The setup already applied it to an empty database, so
 * each test stores a report in the old shape, as production held them, and runs it again.
 */

const screenings = new Screenings();

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0029_recommendation_answers.sql";

/** Runs the migration's statements against the test database. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/** Stores a LinkedIn report as it was written before the migration, past the model's checks. */
async function storeOld(applicationId: ApplicationId, report: object) {
	await db
		.insertInto("screenings")
		.values({
			applicationId,
			source: "linkedin",
			version: 2,
			report: JSON.stringify(report),
			createdAt: Date.now(),
		})
		.execute();
}

/** Two recommendations, the second of which Clef gave no quality for. */
const OLD = {
	silence: null,
	flags: [],
	recommendations: [
		{ writer: "Mona Adel", headline: "Engineering Manager at Paymob", text: "She led it." },
		{ writer: null, headline: null, text: "Great to work with." },
	],
	answers: {
		"timeline-match": { consistent: 0.9, "minor-differences": 0.1 },
		"relationship-1": { "managed-directly": 0.7, senior: 0.3 },
		"quality-1": { relevant: 0.6, specific: 0.4 },
		"relationship-2": { teammate: 1 },
		photo: { professional: 1 },
	},
	prompt: "prompts/0b6f/linkedin.txt",
};

describe("0029_recommendation_answers", () => {
	it("moves each recommendation's answers beside it, null where Clef gave none", async () => {
		const { applicationId } = await application();
		await storeOld(applicationId, OLD);

		await migrate();

		const screening = await screenings.get(applicationId, "linkedin");
		expect(screening?.report).toEqual({
			...OLD,
			recommendations: [
				{
					writer: "Mona Adel",
					headline: "Engineering Manager at Paymob",
					text: "She led it.",
					relationship: { "managed-directly": 0.7, senior: 0.3 },
					quality: { relevant: 0.6, specific: 0.4 },
				},
				{
					writer: null,
					headline: null,
					text: "Great to work with.",
					relationship: { teammate: 1 },
					quality: null,
				},
			],
			answers: {
				"timeline-match": { consistent: 0.9, "minor-differences": 0.1 },
				photo: { professional: 1 },
			},
		});
	});

	it("leaves a report already moved as it is, when run again", async () => {
		const { applicationId } = await application();
		await storeOld(applicationId, OLD);
		await migrate();
		const moved = await screenings.get(applicationId, "linkedin");

		await migrate();

		expect(await screenings.get(applicationId, "linkedin")).toEqual(moved);
	});

	it("leaves a report with no recommendations, and another source's, as they are", async () => {
		const { applicationId } = await application();
		const silent = { ...OLD, silence: "no-linkedin", recommendations: [], answers: {} };
		await storeOld(applicationId, silent);
		const cv = { silence: null, answers: { seniority: { senior: 1 } }, prompt: null };
		await db
			.insertInto("screenings")
			.values({ applicationId, source: "cv", version: 1, report: JSON.stringify(cv), createdAt: 0 })
			.execute();

		await migrate();

		expect((await screenings.get(applicationId, "linkedin"))?.report).toEqual(silent);
		expect((await screenings.get(applicationId, "cv"))?.report).toEqual(cv);
	});
});
