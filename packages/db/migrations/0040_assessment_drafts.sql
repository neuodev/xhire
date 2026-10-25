-- Our assessments become drafts or published, edited in /admin; only published ones reach
-- recruiters. A draft may be incomplete, and one we wrote has no folder or url. Each job already
-- published with one of ours gets its own copy, as publishing now makes, so our edits never reach
-- it. levels goes: nothing reads it, as an assessment's level follows its difficulty.
--
-- SQLite cannot change a CHECK, so the table is rebuilt. Dropping it would count every job's link
-- as broken, failing the migration, so the links are set aside and restored after.

-- Each job's assessment while the table is rebuilt, and for a published job using one of ours, its
-- copy's id: a random version 4 UUID, e.g. 3f9a1b2c-7d4e-4a1b-9c2d-0e1f2a3b4c5d.
CREATE TABLE job_assessments (
	job_id TEXT PRIMARY KEY,
	assessment_id TEXT NOT NULL,
	copy_id TEXT
) STRICT;

INSERT INTO job_assessments (job_id, assessment_id, copy_id)
SELECT
	jobs.id,
	jobs.assessment_id,
	CASE
		WHEN jobs.status <> 'draft' AND assessments.org_id IS NULL THEN
			lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4'
			|| substr(lower(hex(randomblob(2))), 2) || '-'
			|| substr('89ab', 1 + abs(random()) % 4, 1) || substr(lower(hex(randomblob(2))), 2)
			|| '-' || lower(hex(randomblob(6)))
	END
FROM jobs
JOIN assessments ON assessments.id = jobs.assessment_id;

UPDATE jobs SET assessment_id = NULL WHERE assessment_id IS NOT NULL;

CREATE TABLE assessments_new (
	id TEXT PRIMARY KEY,
	-- The organization that owns it; null for one of ours, shared by everyone.
	org_id TEXT,
	-- The recruiter who made a company's assessment; null for one of ours.
	created_by TEXT,
	-- The one of ours a company's was made from, whose folder holds its data files; null when it
	-- was made from scratch.
	based_on TEXT REFERENCES assessments_new (id),
	-- One of ours' folder, locally and in R2: sticky-notes-board; null for one we wrote.
	slug TEXT UNIQUE,
	-- The take-home one of ours was rewritten from; null for one we wrote.
	url TEXT,
	-- Whether one of ours reaches recruiters: 'draft' or 'published'; null for a company's.
	status TEXT CHECK (status IN ('draft', 'published')),
	title TEXT NOT NULL,
	-- What the assessment tests, in the recruiter's words.
	focus TEXT NOT NULL,
	-- Markdown shown to the candidate; null until written.
	instructions TEXT,
	-- Expected time to complete; null when untimed.
	duration_minutes INTEGER CHECK (duration_minutes > 0),
	-- The work it mainly tests.
	category TEXT CHECK (
		category IN (
			'backend', 'frontend', 'full-stack', 'mobile', 'devops', 'security', 'ai-engineering', 'ml',
			'deep-learning', 'nlp', 'computer-vision', 'data-science', 'data-engineering',
			'data-analytics'
		)
	),
	-- easy fits a junior, medium a mid-level engineer, hard a senior.
	difficulty TEXT CHECK (difficulty IN ('easy', 'medium', 'hard')),
	-- As JSON: ["rest-api", "concurrency"].
	tags TEXT CHECK (json_valid(tags) AND json_type(tags) = 'array'),
	-- What we grade, as JSON, in order; never shown to the candidate.
	rubric TEXT CHECK (json_valid(rubric) AND json_type(rubric) = 'array'),
	-- The data files the candidate receives, as JSON paths in its folder: ["data/sales.csv"]; []
	-- when there are none.
	data_files TEXT CHECK (json_valid(data_files) AND json_type(data_files) = 'array'),
	-- How well one of ours holds up as a take-home, from 1 to 5.
	quality INTEGER CHECK (quality BETWEEN 1 AND 5),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	-- One of ours has a status and its lists, a folder and url together, files only in a folder,
	-- and once published all recruiters need; a company's has a maker, and none of ours' own columns.
	CHECK (
		CASE
			WHEN org_id IS NULL THEN created_by IS NULL AND based_on IS NULL AND status IS NOT NULL
				AND tags IS NOT NULL AND rubric IS NOT NULL AND data_files IS NOT NULL
				AND (slug IS NULL) = (url IS NULL)
				AND (slug IS NOT NULL OR json_array_length(data_files) = 0)
				AND (
					status = 'draft'
					OR (
						title <> '' AND focus <> '' AND instructions IS NOT NULL
						AND duration_minutes IS NOT NULL AND category IS NOT NULL
						AND difficulty IS NOT NULL AND quality IS NOT NULL
						AND json_array_length(rubric) > 0
					)
				)
			ELSE created_by IS NOT NULL AND coalesce(slug, url, quality, status) IS NULL
		END
	)
) STRICT;

-- Ours so far are all published, as recruiters already choose from them.
INSERT INTO assessments_new (
	id, org_id, created_by, based_on, slug, url, status, title, focus, instructions,
	duration_minutes, category, difficulty, tags, rubric, data_files, quality, created_at, updated_at
)
SELECT
	id, org_id, created_by, based_on, slug, url, CASE WHEN org_id IS NULL THEN 'published' END,
	title, focus, instructions, duration_minutes, category, difficulty, tags, rubric, data_files,
	quality, created_at, updated_at
FROM assessments;

DROP TABLE assessments;

ALTER TABLE assessments_new RENAME TO assessments;

CREATE INDEX assessments_org ON assessments (org_id);

-- The copies, made by each job's recruiter, as Jobs.publish makes them.
INSERT INTO assessments (
	id, org_id, created_by, based_on, title, focus, instructions, duration_minutes, category,
	difficulty, tags, rubric, data_files, created_at, updated_at
)
SELECT
	job_assessments.copy_id, jobs.org_id, jobs.created_by, ours.id, ours.title, ours.focus,
	ours.instructions, ours.duration_minutes, ours.category, ours.difficulty, ours.tags,
	ours.rubric, ours.data_files, CAST(unixepoch('subsec') * 1000 AS INTEGER),
	CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM job_assessments
JOIN jobs ON jobs.id = job_assessments.job_id
JOIN assessments AS ours ON ours.id = job_assessments.assessment_id
WHERE job_assessments.copy_id IS NOT NULL;

UPDATE jobs
SET assessment_id = (
	SELECT coalesce(copy_id, assessment_id) FROM job_assessments WHERE job_id = jobs.id
)
WHERE id IN (SELECT job_id FROM job_assessments);

DROP TABLE job_assessments;
