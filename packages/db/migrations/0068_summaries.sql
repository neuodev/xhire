-- What each stage found, in words, for the recruiter: one summary per application and subject, which
-- writing again replaces. Its rules live in zod (SummarySchema in schemas/summaries.ts).
CREATE TABLE summaries (
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	-- What it summarises: cv, linkedin, github, assessment, screening or technical.
	subject TEXT NOT NULL,
	-- The version of the prompt that wrote the row.
	version INTEGER NOT NULL,
	-- JSON: the summary in each language it was written in, { "ar": "…", "en": "…" }.
	text_by_locale TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (application_id, subject)
) STRICT;
