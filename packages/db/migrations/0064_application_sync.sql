-- What keeps a job's workflow and its applications' workflows in step, one row per application that has
-- reported or been advanced. A table of its own, as a change to `applications` would have to rebuild it.
CREATE TABLE application_sync (
	application_id TEXT PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
	-- How many times the application has told the job where it stands: a later report has a higher one.
	version INTEGER NOT NULL,
	-- JSON: the move the job has ordered and the application has not reported on since, or null.
	advance TEXT
) STRICT;
