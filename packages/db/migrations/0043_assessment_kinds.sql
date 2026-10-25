-- Every assessment is one of two kinds, now a column instead of read from org_id: curated, ours,
-- which every company chooses from, or custom, a company's own. The table also holds what the app
-- already keeps to: lists are never null, [] when empty, and a time is whole hours from 1 to 20.
-- based_on and jobs.assessment_id get the indexes their lookups lacked.
--
-- SQLite cannot change a CHECK, so the table is rebuilt. Dropping it would count every job's link
-- as broken, failing the migration, so the links are set aside and restored after, as in 0040.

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
	kind TEXT NOT NULL CHECK (kind IN ('curated', 'custom')),
	title TEXT NOT NULL,
	-- What the assessment tests, in the recruiter's words.
	focus TEXT NOT NULL,
	-- Markdown shown to the candidate; null until written.
	instructions TEXT,
	-- The time candidates have, in minutes, as whole hours from 1 (60) to 20 (1200); null until set.
	duration_minutes INTEGER CHECK (
		duration_minutes BETWEEN 60 AND 1200 AND duration_minutes % 60 = 0
	),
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
	-- As JSON: ["rest-api", "concurrency"]; [] when it has none.
	tags TEXT NOT NULL CHECK (json_valid(tags) AND json_type(tags) = 'array'),
	-- What we grade, as JSON, in order; never shown to the candidate. [] while none is written.
	rubric TEXT NOT NULL CHECK (json_valid(rubric) AND json_type(rubric) = 'array'),
	-- The data files the candidate receives, as JSON paths in its folder: ["data/sales.csv"]; []
	-- when there are none.
	data_files TEXT NOT NULL CHECK (json_valid(data_files) AND json_type(data_files) = 'array'),
	-- Whether a curated one reaches recruiters: 'draft' or 'published'.
	status TEXT CHECK (status IN ('draft', 'published')),
	-- A curated one's folder, locally and in R2: sticky-notes-board; null for one we wrote.
	slug TEXT UNIQUE,
	-- The take-home a curated one was rewritten from; null for one we wrote.
	url TEXT,
	-- How well a curated one holds up as a take-home, from 1 to 5.
	quality INTEGER CHECK (quality BETWEEN 1 AND 5),
	-- The organization that owns a custom one.
	org_id TEXT,
	-- The recruiter who made a custom one.
	created_by TEXT,
	-- The curated one a custom one was copied from; null when it was made from scratch.
	based_on TEXT REFERENCES assessments_new (id),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	-- A curated one has a status, a folder and url together, files only in a folder, and once
	-- published all recruiters need; a custom one has an owner and a maker, and none of curated's
	-- own columns.
	CHECK (
		CASE kind
			WHEN 'curated' THEN org_id IS NULL AND created_by IS NULL AND based_on IS NULL
				AND status IS NOT NULL AND (slug IS NULL) = (url IS NULL)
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
			WHEN 'custom' THEN org_id IS NOT NULL AND created_by IS NOT NULL
				AND coalesce(status, slug, url, quality) IS NULL
		END
	)
) STRICT;

-- One without an organization is curated. A missing list becomes [], and a time is rounded up to
-- whole hours and cut at 20, as 0042 did; SQLite divides integers whole:
--   270 → (270 + 59) / 60 × 60 = 300 (5 h);  240 stays 240;  2790 → 1200 (20 h)
INSERT INTO assessments_new (
	id, kind, title, focus, instructions, duration_minutes, category, difficulty, tags, rubric,
	data_files, status, slug, url, quality, org_id, created_by, based_on, created_at, updated_at
)
SELECT
	id, CASE WHEN org_id IS NULL THEN 'curated' ELSE 'custom' END, title, focus, instructions,
	MIN(1200, (duration_minutes + 59) / 60 * 60), category, difficulty, coalesce(tags, '[]'),
	coalesce(rubric, '[]'), coalesce(data_files, '[]'), status, slug, url, quality, org_id,
	created_by, based_on, created_at, updated_at
FROM assessments;

DROP TABLE assessments;

ALTER TABLE assessments_new RENAME TO assessments;

CREATE INDEX assessments_org ON assessments (org_id);

CREATE INDEX assessments_based_on ON assessments (based_on);

UPDATE jobs
SET assessment_id = (SELECT assessment_id FROM job_assessments WHERE job_id = jobs.id)
WHERE id IN (SELECT job_id FROM job_assessments);

DROP TABLE job_assessments;

CREATE INDEX jobs_assessment ON jobs (assessment_id);
