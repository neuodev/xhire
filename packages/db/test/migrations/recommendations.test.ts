import { env } from "cloudflare:workers";
import { application } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

/**
 * migrations/0029_recommendation_answers.sql: a LinkedIn report stored before it moves each
 * recommendation's two answers beside it. Migration 0056 has since renamed the table it ran on, so
 * each test makes that table again as it stood, stores a report in the old shape, as production held
 * them, and runs the migration against it.
 */

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0029_recommendation_answers.sql";

/** The table the migration ran on, as it stood then. */
const OLD_TABLE = `
	CREATE TABLE IF NOT EXISTS screenings (
		application_id TEXT NOT NULL,
		source TEXT NOT NULL,
		version INTEGER NOT NULL,
		report TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		PRIMARY KEY (application_id, source)
	) STRICT
`;

/** A row of it, as far as these tests read one. */
const RowSchema = z.object({ report: z.string() });

/** Runs the migration's statements against the test database. */
async function migrate() {
	const migration = env.TEST_MIGRATIONS.find(({ name }) => name === MIGRATION);
	if (migration === undefined) throw new Error(`No migration named ${MIGRATION}`);
	await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
}

/** Stores a report as it was written before the migration, past the model's checks. */
async function storeOld({
	applicationId,
	source,
	report,
}: {
	/** The application it is about. */
	applicationId: ApplicationId;
	/** The source it read. */
	source: string;
	/** The report, in the old shape. */
	report: object;
}) {
	await env.DB.prepare(
		"INSERT INTO screenings (application_id, source, version, report, created_at) VALUES (?, ?, 2, ?, 0)",
	)
		.bind(applicationId, source, JSON.stringify(report))
		.run();
}

/** The report stored for this source, as JSON read back. */
async function readReport(applicationId: ApplicationId, source: string): Promise<unknown> {
	const row = await env.DB.prepare(
		"SELECT report FROM screenings WHERE application_id = ? AND source = ?",
	)
		.bind(applicationId, source)
		.first();
	return JSON.parse(RowSchema.parse(row).report);
}

/** Two recommendations, the second of which Clef gave no quality for. */
const OLD = {
	silence: null,
	flags: [],
	recommendations: [
		{ writer: "Hesham Adel", headline: "Engineering Manager at Paymob", text: "He led it." },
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

beforeEach(async () => {
	await env.DB.prepare(OLD_TABLE).run();
});

describe("0029_recommendation_answers", () => {
	it("moves each recommendation's answers beside it, null where Clef gave none", async () => {
		const { applicationId } = await application();
		await storeOld({ applicationId, source: "linkedin", report: OLD });

		await migrate();

		expect(await readReport(applicationId, "linkedin")).toEqual({
			...OLD,
			recommendations: [
				{
					writer: "Hesham Adel",
					headline: "Engineering Manager at Paymob",
					text: "He led it.",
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
		await storeOld({ applicationId, source: "linkedin", report: OLD });
		await migrate();
		const moved = await readReport(applicationId, "linkedin");

		await migrate();

		expect(await readReport(applicationId, "linkedin")).toEqual(moved);
	});

	it("leaves a report with no recommendations, and another source's, as they are", async () => {
		const { applicationId } = await application();
		const silent = { ...OLD, silence: "no-linkedin", recommendations: [], answers: {} };
		await storeOld({ applicationId, source: "linkedin", report: silent });
		const cv = { silence: null, answers: { seniority: { senior: 1 } }, prompt: null };
		await storeOld({ applicationId, source: "cv", report: cv });

		await migrate();

		expect(await readReport(applicationId, "linkedin")).toEqual(silent);
		expect(await readReport(applicationId, "cv")).toEqual(cv);
	});
});
