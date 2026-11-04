-- What the engine found reading a candidate's sources is candidate analysis, as the stage is called
-- since 0054, so its table takes that name. SQLite cannot drop a CHECK in place, so the table is made
-- again, copied across: AnalysisSchema (schemas/analyses.ts) alone says what its values may be.
CREATE TABLE analyses (
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	source TEXT NOT NULL,
	-- The version of the source's algorithm that produced the row.
	version INTEGER NOT NULL,
	-- JSON: Clef's answers and what our code measured (see schemas/analyses.ts).
	report TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (application_id, source)
) STRICT;

INSERT INTO analyses (application_id, source, version, report, created_at)
SELECT application_id, source, version, report, created_at FROM screenings;

DROP TABLE screenings;
