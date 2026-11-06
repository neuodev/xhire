import { env } from "cloudflare:workers";
import { application } from "@test/seed";
import {
	type InterviewId,
	newInterviewId,
	newInterviewQuestionId,
	newNoteId,
	newSectionId,
} from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Interviews } from "@/models/interviews";

/**
 * migrations/0057_interview_lifecycle.sql: `started_at` moves to `joined_at`, then comes from the
 * earliest question, `expired` becomes `dormant`, and every table below `interviews` is made again so
 * that dropping it deletes none of their rows. The setup already applied it to an empty database, so
 * each test stores rows as production held them before it, and runs it again, without the one table
 * it creates afresh, then the later ones that change `interviews`, so the model reads the table it knows.
 */

/** The model reading the rows back. */
const interviews = new Interviews();

/** The migration under test, as the setup read it from migrations/. */
const MIGRATION = "0057_interview_lifecycle.sql";

/** The migrations after it that change `interviews`, in order. */
const LATER = ["0066_interview_video.sql"] as const;

/** A migration's statements, as the setup read it from migrations/. */
function readQueries(name: string): string[] {
	const migration = env.TEST_MIGRATIONS.find((each) => each.name === name);
	if (migration === undefined) throw new Error(`No migration named ${name}`);
	return migration.queries;
}

/** When the rows were written, in ms: invited, first connected, first question, ended, expiring. */
const INVITED_AT = 1_000;
const CONNECTED_AT = 2_000;
const ASKED_AT = 3_000;
const ENDED_AT = 4_000;
const EXPIRES_AT = 9_000;

/**
 * interview_snapshots as production held it before the migration, which 0050 made and 0057 copies: a
 * later migration dropped it (0062), so the setup's database has it only once a test here ran 0057.
 */
const SNAPSHOTS_BEFORE = `CREATE TABLE IF NOT EXISTS interview_snapshots (
	id TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
	language TEXT NOT NULL,
	code TEXT NOT NULL,
	taken_at INTEGER NOT NULL
) STRICT`;

/**
 * Runs the migration's statements, then LATER's, against the test database, as on production's: without
 * the table it creates afresh, and with the one it copies that a later migration dropped.
 */
async function migrate() {
	const queries = [MIGRATION, ...LATER].flatMap(readQueries);
	await env.DB.batch([
		env.DB.prepare("DROP TABLE interview_sessions"),
		env.DB.prepare(SNAPSHOTS_BEFORE),
		...queries.map((query) => env.DB.prepare(query)),
	]);
}

/** An interview's row as production held it before the migration. */
async function storeInterview({
	status,
	startedAt,
	endedAt,
	endReason,
}: {
	/** "invited", "completed" or "expired". */
	status: string;
	/** Then, when the candidate first connected. */
	startedAt: number | null;
	/** When it was over; null while invited. */
	endedAt: number | null;
	/** Why it was over; null unless completed. */
	endReason: string | null;
}): Promise<InterviewId> {
	const applied = await application();
	const id = newInterviewId();
	await env.DB.prepare(
		"INSERT INTO interviews (id, application_id, kind, status, plan, invited_at, expires_at, started_at, ended_at, end_reason) VALUES (?, ?, 'screening', ?, 'plan.json', ?, ?, ?, ?, ?)",
	)
		.bind(id, applied.applicationId, status, INVITED_AT, EXPIRES_AT, startedAt, endedAt, endReason)
		.run();
	return id;
}

/** A section of the interview, at `position`, holding one question asked at `askedAt`. */
async function storeQuestion({
	interviewId,
	position,
	askedAt,
}: {
	/** The interview. */
	interviewId: InterviewId;
	/** Where the section comes. */
	position: number;
	/** When its question was asked; null while pending. */
	askedAt: number | null;
}) {
	const sectionId = newSectionId();
	const questionId = newInterviewQuestionId();
	const status = askedAt === null ? "pending" : "in-progress";
	await env.DB.batch([
		env.DB.prepare(
			"INSERT INTO interview_sections (id, interview_id, name, position) VALUES (?, ?, ?, ?)",
		).bind(sectionId, interviewId, `section-${position}`, position),
		env.DB.prepare(
			"INSERT INTO interview_questions (id, section_id, position, question, priority, minutes, status, started_at) VALUES (?, ?, 0, 'Why?', 'must', 3, ?, ?)",
		).bind(questionId, sectionId, status, askedAt),
	]);
	return { sectionId, questionId };
}

describe("0057_interview_lifecycle", () => {
	it("moves the first connect to joinedAt, and starts it at the earliest question", async () => {
		const interviewId = await storeInterview({
			status: "invited",
			startedAt: CONNECTED_AT,
			endedAt: null,
			endReason: null,
		});
		await storeQuestion({ interviewId, position: 0, askedAt: ASKED_AT + 1 });
		await storeQuestion({ interviewId, position: 1, askedAt: ASKED_AT });
		await storeQuestion({ interviewId, position: 2, askedAt: null });

		await migrate();

		expect(await interviews.get(interviewId)).toMatchObject({
			status: "invited",
			openedAt: CONNECTED_AT,
			joinedAt: CONNECTED_AT,
			rejoinedAt: null,
			startedAt: ASKED_AT,
			leftAt: null,
		});
	});

	it("leaves one connected but never asked anything unstarted", async () => {
		const interviewId = await storeInterview({
			status: "invited",
			startedAt: CONNECTED_AT,
			endedAt: null,
			endReason: null,
		});
		await storeQuestion({ interviewId, position: 0, askedAt: null });

		await migrate();

		expect(await interviews.get(interviewId)).toMatchObject({
			joinedAt: CONNECTED_AT,
			startedAt: null,
		});
	});

	it("makes an expired one dormant, and leaves a completed one as it was", async () => {
		const expired = await storeInterview({
			status: "expired",
			startedAt: null,
			endedAt: ENDED_AT,
			endReason: null,
		});
		const completed = await storeInterview({
			status: "completed",
			startedAt: CONNECTED_AT,
			endedAt: ENDED_AT,
			endReason: "covered",
		});

		await migrate();

		expect(await interviews.get(expired)).toMatchObject({
			status: "dormant",
			openedAt: null,
			joinedAt: null,
		});
		expect(await interviews.get(completed)).toMatchObject({
			status: "completed",
			endReason: "covered",
			endedAt: ENDED_AT,
		});
	});

	it("keeps every row below the interview, and still deletes them with it", async () => {
		const interviewId = await storeInterview({
			status: "invited",
			startedAt: CONNECTED_AT,
			endedAt: null,
			endReason: null,
		});
		const stored = await storeQuestion({ interviewId, position: 0, askedAt: ASKED_AT });
		const noteId = newNoteId();
		await env.DB.batch([
			env.DB.prepare(
				"INSERT INTO interview_notes (id, interview_id, question_id, text, created_at) VALUES (?, ?, ?, 'Led it.', 1)",
			).bind(noteId, interviewId, stored.questionId),
			env.DB.prepare(
				"INSERT INTO interview_code (interview_id, language, code, saved_at) VALUES (?, 'python', 'pass', 1)",
			).bind(interviewId),
		]);

		await migrate();

		expect(await interviews.readSections(interviewId)).toMatchObject([
			{ questions: [{ id: stored.questionId, status: "in-progress", startedAt: ASKED_AT }] },
		]);
		expect(await interviews.readNotes(interviewId)).toMatchObject([
			{ id: noteId, questionId: stored.questionId },
		]);
		expect(await interviews.readCodes(interviewId)).toHaveLength(1);

		await env.DB.prepare("DELETE FROM interviews WHERE id = ?").bind(interviewId).run();

		expect(await interviews.readSections(interviewId)).toEqual([]);
		expect(await interviews.readNotes(interviewId)).toEqual([]);
		expect(await interviews.readCodes(interviewId)).toEqual([]);
	});

	it("leaves no table below the interview pointing at a table now gone", async () => {
		await migrate();

		const tables = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'interview%' AND sql LIKE '%\\_new%' ESCAPE '\\'",
		).all();

		expect(tables.results).toEqual([]);
	});
});
