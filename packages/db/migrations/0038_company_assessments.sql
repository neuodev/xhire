-- A company's own assessments, next to our curated ones. One of its recruiters makes one, usually by
-- editing one of ours (based_on): a full copy whose content each edit replaces.
--
-- SQLite cannot change a CHECK, so the table is rebuilt and its rows copied. No organization has an
-- assessment yet, so every row copied is curated, and no job uses one yet, so dropping the old table
-- breaks no job's link.

CREATE TABLE assessments_new (
	id TEXT PRIMARY KEY,
	-- The organization that owns it; null for a curated one, shared by everyone.
	org_id TEXT,
	-- The recruiter who made a company's assessment; null for a curated one.
	created_by TEXT,
	-- The curated assessment a company's was made from, whose folder holds its data files; null when
	-- it was made from scratch.
	based_on TEXT REFERENCES assessments_new (id),
	-- A curated one's folder, locally and in R2: sticky-notes-board.
	slug TEXT UNIQUE,
	-- The take-home a curated one was rewritten from.
	url TEXT,
	title TEXT NOT NULL,
	-- What the assessment tests, in the recruiter's words.
	focus TEXT NOT NULL,
	-- Markdown shown to the candidate; null until a generated one has been generated.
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
	-- The levels its brief names, as JSON: ["senior"]; [] when it names none.
	levels TEXT CHECK (json_valid(levels) AND json_type(levels) = 'array'),
	-- What we grade, as JSON, in order; never shown to the candidate.
	rubric TEXT CHECK (json_valid(rubric) AND json_type(rubric) = 'array'),
	-- The data files the candidate receives, as JSON paths in the curated folder:
	-- ["data/sales.csv"]; [] when there are none.
	data_files TEXT CHECK (json_valid(data_files) AND json_type(data_files) = 'array'),
	-- How well a curated one holds up as a take-home, from 1 to 5.
	quality INTEGER CHECK (quality BETWEEN 1 AND 5),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	-- A curated one carries every column but a maker; a company's has a maker, and none of a curated
	-- one's own: its folder, link and quality.
	CHECK (
		CASE
			WHEN org_id IS NULL THEN slug IS NOT NULL AND url IS NOT NULL AND category IS NOT NULL
				AND difficulty IS NOT NULL AND tags IS NOT NULL AND levels IS NOT NULL
				AND rubric IS NOT NULL AND data_files IS NOT NULL AND quality IS NOT NULL
				AND created_by IS NULL AND based_on IS NULL
			ELSE created_by IS NOT NULL AND coalesce(slug, url, quality) IS NULL
		END
	)
) STRICT;

INSERT INTO assessments_new (
	id, org_id, slug, url, title, focus, instructions, duration_minutes, category, difficulty, tags,
	levels, rubric, data_files, quality, created_at, updated_at
)
SELECT
	id, org_id, slug, url, title, focus, instructions, duration_minutes, category, difficulty, tags,
	levels, rubric, data_files, quality, created_at, updated_at
FROM assessments;

DROP TABLE assessments;

ALTER TABLE assessments_new RENAME TO assessments;

CREATE INDEX assessments_org ON assessments (org_id);
