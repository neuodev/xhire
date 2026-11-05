-- Reports stored under the old terms take the new ones, as their schemas parse strictly and would
-- refuse them: why a report was not read is `skipped`, not `silence`; how a repository or a submission
-- is kept is `summary`, not `facts`; what a LinkedIn flag rests on is `details`, not `facts`. Only a
-- report still in the old shape is rewritten (json_type is NULL for a missing key, 'null' for a null),
-- so running it again changes nothing. interview_evaluations is new and holds the new terms already.
--   before: { silence: "no-github", repositories: [] }
--   after:  { skipped: "no-github", repositories: [] }

-- Every analysis, for CV, LinkedIn and GitHub alike.
UPDATE analyses
SET report = json_remove(
	json_set(report, '$.skipped', json_extract(report, '$.silence')),
	'$.silence'
)
WHERE json_type(report, '$.silence') IS NOT NULL;

-- Each LinkedIn flag, in order.
--   before: { flag: "gap", facts: { months: 9 } }
--   after:  { flag: "gap", details: { months: 9 } }
UPDATE analyses
SET report = json_set(
	report,
	'$.flags',
	json((
		SELECT json_group_array(json(renamed))
		FROM (
			SELECT json_remove(
				json_set(item.value, '$.details', json(json_extract(item.value, '$.facts'))),
				'$.facts'
			) AS renamed
			FROM json_each(analyses.report, '$.flags') AS item
			ORDER BY item.key
		)
	))
)
WHERE source = 'linkedin'
	AND json_array_length(report, '$.flags') > 0
	AND json_type(report, '$.flags[0].facts') IS NOT NULL;

-- Each GitHub repository read closely, in order.
--   before: { name: "ledger", facts: { files: 4 } }
--   after:  { name: "ledger", summary: { files: 4 } }
UPDATE analyses
SET report = json_set(
	report,
	'$.repositories',
	json((
		SELECT json_group_array(json(renamed))
		FROM (
			SELECT json_remove(
				json_set(item.value, '$.summary', json(json_extract(item.value, '$.facts'))),
				'$.facts'
			) AS renamed
			FROM json_each(analyses.report, '$.repositories') AS item
			ORDER BY item.key
		)
	))
)
WHERE source = 'github'
	AND json_array_length(report, '$.repositories') > 0
	AND json_type(report, '$.repositories[0].facts') IS NOT NULL;

-- Every assessment's evaluation. Its `facts` is null when it was not read, and stays null as `summary`.
UPDATE assessment_evaluations
SET report = json_remove(
	json_set(
		report,
		'$.skipped', json_extract(report, '$.silence'),
		'$.summary', json(json_extract(report, '$.facts'))
	),
	'$.silence',
	'$.facts'
)
WHERE json_type(report, '$.silence') IS NOT NULL;
