-- How far each application got, as a job's applicants list reads it: its stage, where it stands in it,
-- and since when, written when the candidate applies and then by its workflow at each change
-- (Applications.saveProgress). Stage and state are the app's to check.
--
-- SQLite cannot add a NOT NULL column without a default to a table with rows, so the table is made
-- again, empty, its salary CHECKs moved to SalarySchema. Dropping it deletes all that cascades from it:
-- production holds no applications yet.
DROP TABLE applications;

CREATE TABLE applications (
	id TEXT PRIMARY KEY,
	job_id TEXT NOT NULL REFERENCES jobs (id),
	user_id TEXT NOT NULL REFERENCES candidates (user_id) ON DELETE CASCADE,
	-- The CV as sent. Removing it from the candidate's list keeps it here (see cvs.removed_at),
	-- so the recruiter always reads the CV the candidate applied with.
	cv_id TEXT NOT NULL REFERENCES cvs (id),
	salary_min INTEGER NOT NULL,
	salary_max INTEGER NOT NULL,
	-- The stage it is at: analysis, screening, assessment or technical.
	stage TEXT NOT NULL,
	-- Where it stands in the stage (APPLICANT_STATES).
	state TEXT NOT NULL,
	-- When it reached the stage, in milliseconds.
	since INTEGER NOT NULL,
	created_at INTEGER NOT NULL,
	UNIQUE (job_id, user_id)
) STRICT;

-- The candidate's applications, latest first.
CREATE INDEX applications_user ON applications (user_id, created_at);
