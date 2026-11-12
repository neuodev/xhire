/**
 * The agents tests' database: a SQLite file built from the very migrations D1 runs, and an
 * application seeded into one, written straight in, as a test needs only its rows.
 */

import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	type ApplicationId,
	type InterviewId,
	newApplicationId,
	newInterviewId,
	newOrgId,
	newUserId,
} from "@xhire/common";

/** The schema D1 runs, as numbered SQL files. */
const MIGRATIONS = new URL("../../packages/db/migrations/", import.meta.url);

/** A job's code: seven base62 characters, as jobs.code checks. */
const CODE_LENGTH = 7;

/** The salary the seeded application asks for, in EGP a month. */
const SALARY = { min: 20_000, max: 30_000 };

/** A CV's size in bytes: any above 0. */
const CV_BYTES = 1_024;

/**
 * A fresh SQLite file in a temporary folder, migrated as D1 is, ready to be D1_FILE as the web's
 * local database is in development: /tmp/agents-db-x1y2/db.sqlite.
 */
export function migratedFile(): string {
	const file = path.join(mkdtempSync(path.join(tmpdir(), "agents-db-")), "db.sqlite");
	const sqlite = new DatabaseSync(file);
	/** Every migration, in order: 0001_init.sql, 0002_egypt.sql, … */
	const migrations = readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql"))
		.sort();
	for (const name of migrations) sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	sqlite.close();
	return file;
}

/** A seeded application's ids, and its candidate's and CV's, for taking it out again. */
export type Seeded = {
	orgId: string;
	jobId: string;
	applicationId: ApplicationId;
	userId: string;
	cvId: string;
};

/** Thirty-two base62 characters, new each time: a UUID without its dashes. */
function token(): string {
	return randomUUID().replaceAll("-", "");
}

/**
 * A new candidate's application to a new draft job of a new organisation, written into the
 * SQLite `file`: a job coded 3f2a9c1, a candidate in Maadi with one CV.
 */
export function seededApplication(file: string): Seeded {
	const seeded: Seeded = {
		orgId: newOrgId(),
		jobId: randomUUID(),
		applicationId: newApplicationId(),
		userId: newUserId(),
		cvId: randomUUID(),
	};
	const now = Date.now();
	const sqlite = new DatabaseSync(file);
	sqlite
		.prepare(
			"INSERT INTO jobs (id, org_id, code, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
		)
		.run(seeded.jobId, seeded.orgId, token().slice(0, CODE_LENGTH), seeded.userId, now, now);
	sqlite
		.prepare(
			"INSERT INTO candidates (user_id, location_id, created_at, updated_at) SELECT ?, id, ?, ? FROM locations WHERE name LIKE '%Maadi%' LIMIT 1",
		)
		.run(seeded.userId, now, now);
	sqlite
		.prepare("INSERT INTO cvs (id, user_id, key, name, size, created_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run(seeded.cvId, seeded.userId, `cvs/${seeded.cvId}.pdf`, "cv.pdf", CV_BYTES, now);
	sqlite
		.prepare(
			"INSERT INTO applications (id, job_id, user_id, cv_id, salary_min, salary_max, stage, state, since, created_at) VALUES (?, ?, ?, ?, ?, ?, 'analysis', 'reading', ?, ?)",
		)
		.run(
			seeded.applicationId,
			seeded.jobId,
			seeded.userId,
			seeded.cvId,
			SALARY.min,
			SALARY.max,
			now,
			now,
		);
	sqlite.close();
	return seeded;
}

/** The question a seeded technical interview asks, its solution written to be found if it leaks. */
export const QUESTION = {
	title: "Two Sum",
	difficulty: "easy",
	statement: "Return the indices of the two numbers that add up to the target.",
	solution: "THE-SOLUTION: keep each number's index in a hash map.",
};

/** How long a seeded invitation stays open, in ms: any span above 0. */
const INVITATION_MS = 1_000;

/** A new application invited to its technical interview, its job asking no question yet. */
export function seededInvitation(file: string): Seeded & { interviewId: InterviewId } {
	const seeded = seededApplication(file);
	const interviewId = newInterviewId();
	const now = Date.now();
	const sqlite = new DatabaseSync(file);
	sqlite
		.prepare(
			"INSERT INTO interviews (id, application_id, kind, status, plan, invited_at, expires_at) VALUES (?, ?, 'technical', 'invited', 'plan.json', ?, ?)",
		)
		.run(interviewId, seeded.applicationId, now, now + INVITATION_MS);
	sqlite.close();
	return { ...seeded, interviewId };
}

/** A new application invited to its technical interview, its job asking QUESTION. */
export function seededInterview(file: string): Seeded & { interviewId: InterviewId } {
	const seeded = seededInvitation(file);
	const questionId = randomUUID();
	const now = Date.now();
	const sqlite = new DatabaseSync(file);
	sqlite
		.prepare(
			"INSERT INTO questions (id, source, source_id, status, title, difficulty, tags, statement, solution, created_at, updated_at) VALUES (?, 'custom', ?, 'published', ?, ?, '[]', ?, ?, ?, ?)",
		)
		.run(
			questionId,
			questionId,
			QUESTION.title,
			QUESTION.difficulty,
			QUESTION.statement,
			QUESTION.solution,
			now,
			now,
		);
	sqlite.prepare("UPDATE jobs SET question_id = ? WHERE id = ?").run(questionId, seeded.jobId);
	sqlite.close();
	return seeded;
}

/** Gives a seeded interview a plan of one spoken question, as the engine writes it. */
export function seedPlan(file: string, interviewId: InterviewId): void {
	const sectionId = randomUUID();
	const sqlite = new DatabaseSync(file);
	sqlite
		.prepare(
			"INSERT INTO interview_sections (id, interview_id, name, position) VALUES (?, ?, 'ownership', 0)",
		)
		.run(sectionId, interviewId);
	sqlite
		.prepare(
			"INSERT INTO interview_questions (id, section_id, position, question, priority, minutes, status, follow_ups, listen_for) VALUES (?, ?, 0, 'What would you own?', 'must', 3, 'pending', '[]', '[]')",
		)
		.run(randomUUID(), sectionId);
	sqlite.close();
}

/**
 * Takes a seeded application out of the SQLite `file` again, with everything written against it
 * (its costs) and everything it was made with (its job, candidate and CV), in an order the
 * foreign keys allow.
 */
export function removeApplication(file: string, seeded: Seeded): void {
	const sqlite = new DatabaseSync(file);
	sqlite.prepare("DELETE FROM model_usage WHERE org_id = ?").run(seeded.orgId);
	sqlite.prepare("DELETE FROM applications WHERE id = ?").run(seeded.applicationId);
	sqlite.prepare("DELETE FROM cvs WHERE id = ?").run(seeded.cvId);
	sqlite.prepare("DELETE FROM candidates WHERE user_id = ?").run(seeded.userId);
	sqlite.prepare("DELETE FROM jobs WHERE id = ?").run(seeded.jobId);
	sqlite.close();
}
