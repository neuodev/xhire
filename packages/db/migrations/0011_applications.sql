-- A candidate's application to a job: which job, who, and the CV they sent with it. One per
-- candidate per job; applying again finds the one they made. Where it stands in the hiring
-- stages (screening, screening call, technical task, interview) comes later, with the engine.
CREATE TABLE applications (
	id TEXT PRIMARY KEY,
	job_id TEXT NOT NULL REFERENCES jobs (id),
	user_id TEXT NOT NULL REFERENCES candidates (user_id) ON DELETE CASCADE,
	-- The CV as sent. Removing it from the candidate's list keeps it here (see cvs.removed_at),
	-- so the recruiter always reads the CV the candidate applied with.
	cv_id TEXT NOT NULL REFERENCES cvs (id),
	created_at INTEGER NOT NULL,
	UNIQUE (job_id, user_id)
) STRICT;

-- The candidate's applications, latest first.
CREATE INDEX applications_user ON applications (user_id, created_at);

-- When the candidate removed the CV from their list; null while it is on it. A removed CV stays,
-- row and file, for the applications that sent it, and no longer shows on the profile or the
-- apply form. Uploading the same file under the same name again brings it back (see Cvs.add).
ALTER TABLE cvs ADD COLUMN removed_at INTEGER;
