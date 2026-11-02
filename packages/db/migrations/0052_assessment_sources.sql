-- A curated assessment's folder no longer needs a source: task-queue sits in its folder, with no
-- public take-home behind it. A url still needs a folder, as every one we rewrote has both.
--
-- SQLite cannot change a CHECK, so the table is rebuilt. Dropping it would count every job's link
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
	-- Whether a curated one reaches recruiters: 'draft' or 'published'.
	status TEXT CHECK (status IN ('draft', 'published')),
	-- A curated one's folder, locally and in R2: sticky-notes-board; null for one we wrote.
	slug TEXT UNIQUE,
	-- The take-home a curated one was rewritten from; null for one with no public source.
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
	-- A curated one has a status, a url only beside a folder, and once published all recruiters
	-- need; a custom one has an owner and a maker, and none of curated's own columns.
	CHECK (
		CASE kind
			WHEN 'curated' THEN org_id IS NULL AND created_by IS NULL AND based_on IS NULL
				AND status IS NOT NULL AND (url IS NULL OR slug IS NOT NULL)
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
