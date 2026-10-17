-- How many candidates a job may take through each stage: the recruiter's budget for it, one row
-- per stage they capped. A stage with no row has no cap, and only the organisation's credit
-- limits it. A cap is a count of candidates, not money: the credit still pays for each one.
--
-- Candidate analysis's cap is also the job's applications: once the job has that many, it takes
-- no new ones. Every stage's cap, analysis included, is the candidates charged for it (pending or
-- settled, see 0016_transactions.sql): those beyond it wait until the recruiter raises it.
--
--   candidate-analysis 100, assessment 15
--   → the 101st applicant cannot apply; the 16th candidate to reach the assessment waits;
--     the screening and technical interviews take as many as the credit pays for
CREATE TABLE job_budgets (
	job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
	stage TEXT NOT NULL CHECK (
		stage IN ('candidate-analysis', 'screening-interview', 'assessment', 'technical-interview')
	),
	-- 0 takes no one through the stage.
	max_candidates INTEGER NOT NULL CHECK (max_candidates >= 0),
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (job_id, stage)
) STRICT;

-- A job's charges for one stage, counted against its cap.
CREATE INDEX transactions_by_job_stage ON transactions (job_id, stage) WHERE kind = 'charge';
