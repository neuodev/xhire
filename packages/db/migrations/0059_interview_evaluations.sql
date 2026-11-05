-- What evaluating a screening interview found, one per interview (docs/interview/screening/evaluation.md).
-- Saving again replaces it, as for the assessment. The report's rules live in zod (InterviewReportSchema in
-- schemas/interviews.ts), so the table has no CHECK.
CREATE TABLE interview_evaluations (
	interview_id TEXT PRIMARY KEY REFERENCES interviews (id) ON DELETE CASCADE,
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	-- The version of the evaluation that wrote the row (engine/src/interview/screening/criteria.ts).
	version INTEGER NOT NULL,
	-- JSON: the report.
	report TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;
