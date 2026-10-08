-- What a candidate brings to a job: how long they have worked, and what they work with. Both are
-- asked at onboarding and kept up to date on their profile page, so jobs and candidates can be
-- matched on the same skill rows (see job_skills).

-- Their years of work in their field, in whole years: 0 for someone just starting out, capped
-- at 50. Null only for candidates who onboarded before this migration, until they next save
-- their profile, which asks for it.
ALTER TABLE candidates ADD COLUMN experience_years INTEGER CHECK (
	experience_years BETWEEN 0 AND 50
);

-- The skills a candidate has, in the order they listed them, strongest first. Our catalogue
-- only: an organization's custom skills are its own, and a candidate belongs to none (the model
-- inserts only rows whose skill has no org_id, which a CHECK cannot read from another table).
CREATE TABLE candidate_skills (
	user_id TEXT NOT NULL REFERENCES candidates (user_id) ON DELETE CASCADE,
	skill_id TEXT NOT NULL REFERENCES skills (id),
	position INTEGER NOT NULL,
	PRIMARY KEY (user_id, skill_id)
) STRICT;

-- For matching a job's skills to the candidates who have them.
CREATE INDEX candidate_skills_skill ON candidate_skills (skill_id);
