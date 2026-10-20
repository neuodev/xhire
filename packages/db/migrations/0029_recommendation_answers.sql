-- A LinkedIn report keeps Clef's two answers about each recommendation beside it, not apart in
-- its answers under relationship-n and quality-n, which were hard to match with their
-- recommendation, for people and for the model writing an interview's plan (see
-- schemas/screenings.ts). Each stored report moves them: recommendation n (json_each's key
-- n - 1) takes answers' relationship-n and quality-n as its relationship and quality, null
-- when Clef gave none, and answers keeps only the profile's own. Clef reads at most 10
-- recommendations (the engine's MAX_RECOMMENDATIONS), so 10 of each leave answers. Only a report
-- still in the old shape is rewritten (its first recommendation has no relationship key at all;
-- json_type is NULL for a missing key, 'null' for a null), so running it again changes nothing.
--   before: { recommendations: [{ writer: "Mona", … }], answers: { "relationship-1": {…}, "quality-1": {…}, photo: {…} } }
--   after:  { recommendations: [{ writer: "Mona", …, relationship: {…}, quality: {…} }], answers: { photo: {…} } }
UPDATE screenings
SET report = json_set(
	json_remove(
		report,
		'$.answers."relationship-1"', '$.answers."quality-1"',
		'$.answers."relationship-2"', '$.answers."quality-2"',
		'$.answers."relationship-3"', '$.answers."quality-3"',
		'$.answers."relationship-4"', '$.answers."quality-4"',
		'$.answers."relationship-5"', '$.answers."quality-5"',
		'$.answers."relationship-6"', '$.answers."quality-6"',
		'$.answers."relationship-7"', '$.answers."quality-7"',
		'$.answers."relationship-8"', '$.answers."quality-8"',
		'$.answers."relationship-9"', '$.answers."quality-9"',
		'$.answers."relationship-10"', '$.answers."quality-10"'
	),
	'$.recommendations',
	(
		SELECT json_group_array(json(answered))
		FROM (
			SELECT json_set(
				item.value,
				'$.relationship',
				json(json_extract(screenings.report, '$.answers."relationship-' || (item.key + 1) || '"')),
				'$.quality',
				json(json_extract(screenings.report, '$.answers."quality-' || (item.key + 1) || '"'))
			) AS answered
			FROM json_each(screenings.report, '$.recommendations') AS item
			ORDER BY item.key
		)
	)
)
WHERE source = 'linkedin'
	AND json_array_length(report, '$.recommendations') > 0
	AND json_type(report, '$.recommendations[0].relationship') IS NULL;
