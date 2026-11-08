-- A score's fractions become whole numbers: `score` is hundredths of a point (87.5 is 8750), and
-- `confidence` and each part's `value` ten-thousandths of 1 (0.8 is 8000), each part's `weight` hundredths
-- of a point. Each is checked by its unit's schema in StageScoreSchema (@xhire/common, measures.ts).
CREATE TABLE stage_scores_scaled (
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	stage TEXT NOT NULL,
	-- The version of the weights that worked it out.
	version INTEGER NOT NULL,
	-- In hundredths of a point; null when nothing could be read of the candidate.
	score INTEGER,
	-- In ten-thousandths of 1: how much of the rubric was answered.
	confidence INTEGER NOT NULL,
	-- JSON: what each question came to.
	parts TEXT NOT NULL,
	-- JSON: what stops the candidate moving on, such as an empty GitHub.
	flags TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (application_id, stage)
) STRICT;

INSERT INTO stage_scores_scaled
SELECT
	application_id,
	stage,
	version,
	CAST(round(score * 100) AS INTEGER),
	CAST(round(confidence * 10000) AS INTEGER),
	(
		SELECT json_group_array(json_object(
			'id', json_extract(part.value, '$.id'),
			'weight', CAST(round(json_extract(part.value, '$.weight') * 100) AS INTEGER),
			'value', CAST(round(json_extract(part.value, '$.value') * 10000) AS INTEGER)
		))
		FROM json_each(stage_scores.parts) AS part
	),
	flags,
	created_at
FROM stage_scores;

DROP TABLE stage_scores;
ALTER TABLE stage_scores_scaled RENAME TO stage_scores;
