-- A candidate's attempt at their job's assessment, one per application. The engine invites them;
-- they open it (read_at, kept from the first time) and submit a public GitHub repository, once.
-- dormant_at marks an attempt the reminders gave up on; the candidate acting again clears it.
--
--   invited_at     read_at        submitted_at   dormant_at
--   1761500000000  null           null           null           invited, not opened
--   1761500000000  1761600000000  null           1762300000000  opened, gone quiet
--   1761500000000  1761600000000  1761900000000  null           submitted
CREATE TABLE attempts (
	application_id TEXT PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
	invited_at INTEGER NOT NULL,
	read_at INTEGER,
	submitted_at INTEGER,
	-- The repository submitted: https://github.com/<owner>/<repo>.
	repository TEXT,
	dormant_at INTEGER,
	CHECK ((submitted_at IS NULL) = (repository IS NULL)),
	CHECK (submitted_at IS NULL OR read_at IS NOT NULL),
	CHECK (submitted_at IS NULL OR dormant_at IS NULL)
) STRICT;

-- The language the candidate applied in, which their emails are written in. Earlier
-- applications take Arabic, the default locale.
ALTER TABLE applications ADD COLUMN locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en'));
