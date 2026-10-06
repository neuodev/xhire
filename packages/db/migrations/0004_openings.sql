-- The jobs candidates browse to apply: every organization's open jobs, latest published first
-- (Jobs.listOpen). Drafts and closed jobs are left out of the index.
CREATE INDEX jobs_open ON jobs (published_at) WHERE status = 'open';
