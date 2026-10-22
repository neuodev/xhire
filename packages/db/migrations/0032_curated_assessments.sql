-- Curated assessments, rewritten by us from public take-homes, next to the ones our AI generates:
-- indexed by `pnpm scripts assessments:indexing`, and kept in R2 under assessments/curated/<slug>/
-- by `pnpm scripts assessments:backup`. The table, empty until now, is dropped and made again.

DROP TABLE assessments;

CREATE TABLE assessments (
	id TEXT PRIMARY KEY,
	-- The organization that owns it; null for a curated one, shared by everyone.
	org_id TEXT,
	-- A curated one's folder, locally and in R2: sticky-notes-board; null for a generated one.
	slug TEXT UNIQUE,
	-- The take-home a curated one was rewritten from; null for a generated one.
	url TEXT,
	title TEXT NOT NULL,
	-- What the assessment tests, in the recruiter's words.
	focus TEXT NOT NULL,
	-- Markdown shown to the candidate; null for a generated one until it has been generated from
	-- the focus.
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
	-- The grader's checks, as JSON; never shown to the candidate.
	rubric TEXT CHECK (json_valid(rubric) AND json_type(rubric) = 'array'),
	-- The data files the candidate receives, as JSON paths in the source repository:
	-- ["data/sales.csv"]; [] when there are none.
	data_files TEXT CHECK (json_valid(data_files) AND json_type(data_files) = 'array'),
	-- How well it holds up as a take-home, from 1 to 5.
	quality INTEGER CHECK (quality BETWEEN 1 AND 5),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	-- A curated one has no organization and carries its folder, link and our grading columns; a
	-- generated one has none of them.
	CHECK (
		CASE
			WHEN org_id IS NULL THEN slug IS NOT NULL AND url IS NOT NULL AND category IS NOT NULL
				AND difficulty IS NOT NULL AND tags IS NOT NULL AND levels IS NOT NULL
				AND rubric IS NOT NULL AND data_files IS NOT NULL AND quality IS NOT NULL
			ELSE coalesce(slug, url, category, difficulty, tags, levels, rubric, data_files, quality)
				IS NULL
		END
	)
) STRICT;

CREATE INDEX assessments_org ON assessments (org_id);
