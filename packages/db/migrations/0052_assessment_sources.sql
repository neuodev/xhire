-- A curated assessment's folder no longer needs a source: task-queue sits in its folder, with no
-- public take-home behind it. The table's rules move from CHECKs to the code (schemas/assessments.ts
-- and the models writing through it), so changing one needs no migration, as in 0050.
--
-- SQLite cannot drop a CHECK, so the table is rebuilt. Dropping it would count every job's link
-- as broken, failing the migration, so the links are set aside and restored after, as in 0043.

-- Each job's assessment while the table is rebuilt.
CREATE TABLE job_assessments (
	job_id TEXT PRIMARY KEY,
	assessment_id TEXT NOT NULL
) STRICT;

INSERT INTO job_assessments (job_id, assessment_id)
SELECT id, assessment_id FROM jobs WHERE assessment_id IS NOT NULL;

UPDATE jobs SET assessment_id = NULL WHERE assessment_id IS NOT NULL;

CREATE TABLE assessments_new (
	id TEXT PRIMARY KEY,
	-- 'curated': ours, which every company chooses from; 'custom': a company's own.
	kind TEXT NOT NULL,
	title TEXT NOT NULL,
	-- What the assessment tests, in the recruiter's words.
	focus TEXT NOT NULL,
	-- Markdown shown to the candidate; null until written.
	instructions TEXT,
	-- The time candidates have, in minutes, as whole hours from 1 (60) to 20 (1200); null until set.
	duration_minutes INTEGER,
	-- The work it mainly tests: backend, frontend, ...
	category TEXT,
	-- easy fits a junior, medium a mid-level engineer, hard a senior.
	difficulty TEXT,
	-- As JSON: ["rest-api", "concurrency"]; [] when it has none.
	tags TEXT NOT NULL,
	-- What we grade, as JSON, in order; never shown to the candidate. [] while none is written.
	rubric TEXT NOT NULL,
	-- Whether a curated one reaches recruiters: 'draft' or 'published'.
	status TEXT,
	-- A curated one's folder, locally and in R2: sticky-notes-board; null for one we wrote.
	slug TEXT UNIQUE,
	-- The take-home a curated one was rewritten from; null for one with no public source.
	url TEXT,
	-- How well a curated one holds up as a take-home, from 1 to 5.
	quality INTEGER,
	-- The organization that owns a custom one.
	org_id TEXT,
	-- The recruiter who made a custom one.
	created_by TEXT,
	-- The curated one a custom one was copied from; null when it was made from scratch.
	based_on TEXT REFERENCES assessments_new (id),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
) STRICT;

INSERT INTO assessments_new (
	id, kind, title, focus, instructions, duration_minutes, category, difficulty, tags, rubric,
	status, slug, url, quality, org_id, created_by, based_on, created_at, updated_at
)
SELECT
	id, kind, title, focus, instructions, duration_minutes, category, difficulty, tags, rubric,
	status, slug, url, quality, org_id, created_by, based_on, created_at, updated_at
FROM assessments;

DROP TABLE assessments;

ALTER TABLE assessments_new RENAME TO assessments;

CREATE INDEX assessments_org ON assessments (org_id);

CREATE INDEX assessments_based_on ON assessments (based_on);

UPDATE jobs
SET assessment_id = (SELECT assessment_id FROM job_assessments WHERE job_id = jobs.id)
WHERE id IN (SELECT job_id FROM job_assessments);

DROP TABLE job_assessments;
