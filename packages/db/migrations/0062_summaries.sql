-- What each stage found, written for the recruiter to read: one summary per application and subject.
-- Writing again replaces it, as for analyses. Its rules live in zod (SummarySchema in
-- schemas/summaries.ts), so the table has no CHECK.
CREATE TABLE summaries (
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	-- What it summarises: a source analysis read (cv, linkedin, github), or an interview (screening,
	-- technical).
	subject TEXT NOT NULL,
	-- The version of the prompt that wrote the row.
	version INTEGER NOT NULL,
	text TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (application_id, subject)
) STRICT;
