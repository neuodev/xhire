-- A candidate's submission for their job's assessment, one per application. The engine assigns
-- it; they open it (opened_at, kept from the first time) and submit a public GitHub repository,
-- once. dormant_at marks one the reminders gave up on; the candidate acting again clears it.
--
--   assigned_at    opened_at      submitted_at   dormant_at
--   1761500000000  null           null           null           assigned, not opened
--   1761500000000  1761600000000  null           1762300000000  opened, gone quiet
--   1761500000000  1761600000000  1761900000000  null           submitted
CREATE TABLE assessment_submissions (
	application_id TEXT PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
	assigned_at INTEGER NOT NULL,
	opened_at INTEGER,
	submitted_at INTEGER,
	-- https://github.com/<owner>/<repo>
	repository_url TEXT,
	dormant_at INTEGER,
	CHECK ((submitted_at IS NULL) = (repository_url IS NULL)),
	CHECK (submitted_at IS NULL OR opened_at IS NOT NULL),
	CHECK (submitted_at IS NULL OR dormant_at IS NULL)
) STRICT;

-- The language the candidate uses Xhire in, which their emails are written in. Candidates from
-- before it take Arabic, the default locale.
ALTER TABLE candidates ADD COLUMN locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en'));
