-- What screening found about an application, one row per source the engine read: the score
-- against the job and the report behind it (docs/algorithm/). Screening a source again
-- replaces its row.
CREATE TABLE screenings (
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	source TEXT NOT NULL CHECK (source IN ('linkedin', 'cv', 'github')),
	-- The version of the source's algorithm that produced the row.
	version INTEGER NOT NULL CHECK (version > 0),
	-- Out of 100; null when the source gave too little to score fairly, high or low (the
	-- report says why).
	score INTEGER CHECK (score BETWEEN 0 AND 100),
	-- JSON: the criteria, flags and decisions behind the score (see schemas/screenings.ts).
	report TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (application_id, source)
) STRICT;
