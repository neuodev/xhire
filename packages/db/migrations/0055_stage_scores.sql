-- What a stage's score came to for an application, worked out from its reports, which it leaves alone.
-- One row per application and stage: scoring again replaces it. What each value may be is in
-- StageScoreSchema (schemas/scores.ts).
CREATE TABLE stage_scores (
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	stage TEXT NOT NULL,
	-- The version of the weights that worked it out.
	version INTEGER NOT NULL,
	-- From 0 to 100; null when nothing could be read of the candidate.
	score REAL,
	-- From 0 to 1: how much of the rubric was answered.
	confidence REAL NOT NULL,
	-- JSON: what each question came to.
	parts TEXT NOT NULL,
	-- JSON: what stops the candidate moving on, such as an empty GitHub.
	flags TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (application_id, stage)
) STRICT;
