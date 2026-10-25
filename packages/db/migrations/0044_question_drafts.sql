-- Our questions become drafts or published, managed in /admin; only published ones reach
-- recruiters. A draft may be incomplete, so its difficulty may be unset. One an admin edited keeps
-- the edit: `pnpm scripts leetcode:indexing` leaves it as it is (edited_at).
--
-- SQLite cannot change a CHECK, so the table is rebuilt. Dropping it would count every job's link
-- as broken, failing the migration, so the links are set aside and restored after.

-- Each job's question while the table is rebuilt.
CREATE TABLE job_questions (
	job_id TEXT PRIMARY KEY,
	question_id TEXT NOT NULL
) STRICT;

INSERT INTO job_questions (job_id, question_id)
SELECT id, question_id FROM jobs WHERE question_id IS NOT NULL;

UPDATE jobs SET question_id = NULL WHERE question_id IS NOT NULL;

CREATE TABLE questions_new (
	id TEXT PRIMARY KEY,
	-- The organization that owns it; null for one of ours, shared by everyone.
	org_id TEXT,
	-- The recruiter who made a company's question; null for one of ours.
	created_by TEXT,
	-- The one of ours a company's was copied from, whose folder in R2 holds its images.
	based_on TEXT REFERENCES questions_new (id),
	-- Where one of ours comes from: LeetCode, or a tech lead of ours.
	source TEXT CHECK (source IN ('leetcode', 'custom')),
	-- One of ours' id at its source: LeetCode's slug, e.g. two-sum; a custom one's own id.
	source_id TEXT,
	-- The number its source shows it under, e.g. 1 for Two Sum; null for a custom or company's one.
	number TEXT,
	-- Whether one of ours reaches recruiters: 'draft' or 'published'; null for a company's.
	status TEXT CHECK (status IN ('draft', 'published')),
	-- When an admin last edited one of ours, in milliseconds; null while it is as indexed.
	edited_at INTEGER,
	title TEXT NOT NULL,
	-- Null only on a draft of ours.
	difficulty TEXT CHECK (difficulty IN ('easy', 'medium', 'hard')),
	-- Its topics, as JSON: ["Array", "Hash Table"].
	tags TEXT NOT NULL CHECK (json_valid(tags) AND json_type(tags) = 'array'),
	-- Markdown, its examples and constraints included. Images are linked by their file name in R2,
	-- next to question.json.
	statement TEXT NOT NULL,
	-- Markdown, its code included; null when it has none. Never shown to the candidate.
	solution TEXT,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	UNIQUE (source, source_id),
	-- One of ours has a source and a status, and once published all recruiters need; a company's
	-- has a maker, an original and a difficulty, and none of ours' columns.
	CHECK (
		CASE
			WHEN org_id IS NULL THEN created_by IS NULL AND based_on IS NULL AND source IS NOT NULL
				AND source_id IS NOT NULL AND status IS NOT NULL
				AND (status = 'draft' OR (title <> '' AND statement <> '' AND difficulty IS NOT NULL))
			ELSE created_by IS NOT NULL AND based_on IS NOT NULL AND difficulty IS NOT NULL
				AND coalesce(source, source_id, number, status, edited_at) IS NULL
		END
	)
) STRICT;

-- Ours first, as the companies' copies point at them. Ours so far are all published, as
-- recruiters already choose from them.
INSERT INTO questions_new (
	id, source, source_id, number, status, title, difficulty, tags, statement, solution,
	created_at, updated_at
)
SELECT
	id, source, source_id, number, 'published', title, difficulty, tags, statement, solution,
	created_at, updated_at
FROM questions
WHERE org_id IS NULL;

INSERT INTO questions_new (
	id, org_id, created_by, based_on, title, difficulty, tags, statement, solution, created_at,
	updated_at
)
SELECT
	id, org_id, created_by, based_on, title, difficulty, tags, statement, solution, created_at,
	updated_at
FROM questions
WHERE org_id IS NOT NULL;

DROP TABLE questions;

ALTER TABLE questions_new RENAME TO questions;

CREATE INDEX questions_org ON questions (org_id);

UPDATE jobs
SET question_id = (SELECT question_id FROM job_questions WHERE job_id = jobs.id)
WHERE id IN (SELECT job_id FROM job_questions);

DROP TABLE job_questions;
