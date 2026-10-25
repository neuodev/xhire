-- A job's technical question, which its recruiter chooses from ours. A recruiter edits a copy, the
-- company's own (based_on), as with assessments, and publishing copies one of ours into the
-- company's, so our edits never reach the job's candidates. Statements hold Markdown from the next
-- `pnpm scripts leetcode:indexing`.
--
-- SQLite cannot change a CHECK, so the table is rebuilt; no job links a question yet.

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
	-- One of ours' id at its source: LeetCode's slug, e.g. two-sum.
	source_id TEXT,
	-- The number its source shows it under, e.g. 1 for Two Sum; null for a custom or company's one.
	number TEXT,
	title TEXT NOT NULL,
	difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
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
	-- One of ours has a source; a company's has a maker and an original, and none of ours' columns.
	CHECK (
		CASE
			WHEN org_id IS NULL THEN created_by IS NULL AND based_on IS NULL AND source IS NOT NULL
				AND source_id IS NOT NULL
			ELSE created_by IS NOT NULL AND based_on IS NOT NULL
				AND coalesce(source, source_id, number) IS NULL
		END
	)
) STRICT;

INSERT INTO questions_new (
	id, source, source_id, number, title, difficulty, tags, statement, solution, created_at,
	updated_at
)
SELECT
	id, source, source_id, number, title, difficulty, tags, statement, solution,
	CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM questions;

DROP TABLE questions;

ALTER TABLE questions_new RENAME TO questions;

CREATE INDEX questions_org ON questions (org_id);

-- The question its technical interview asks; null until one is chosen.
ALTER TABLE jobs ADD COLUMN question_id TEXT REFERENCES questions (id);
