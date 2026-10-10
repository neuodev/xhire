-- The salary a candidate asks for when they apply: whole EGP a month, from salary_min to
-- salary_max (equal for one figure). Set once, never changed (see Applications.apply).
--
-- SQLite cannot add a NOT NULL column without a default to a table with rows, so the table is
-- made again, empty. The applications dropped were test data; their CVs stay.
DROP TABLE applications;

CREATE TABLE applications (
	id TEXT PRIMARY KEY,
	job_id TEXT NOT NULL REFERENCES jobs (id),
	user_id TEXT NOT NULL REFERENCES candidates (user_id) ON DELETE CASCADE,
	-- The CV as sent. Removing it from the candidate's list keeps it here (see cvs.removed_at),
	-- so the recruiter always reads the CV the candidate applied with.
	cv_id TEXT NOT NULL REFERENCES cvs (id),
	-- The upper bound, MAX_MONTHLY_SALARY, is the app's to check.
	salary_min INTEGER NOT NULL CHECK (salary_min > 0),
	salary_max INTEGER NOT NULL CHECK (salary_max > 0),
	created_at INTEGER NOT NULL,
	UNIQUE (job_id, user_id),
	CHECK (salary_max >= salary_min)
) STRICT;

-- The candidate's applications, latest first.
CREATE INDEX applications_user ON applications (user_id, created_at);
