-- The technical interview questions recruiters pick from, statement and solution included,
-- written by `pnpm scripts leetcode:indexing` from the packaged questions. Their images, and a
-- backup of each question as one file, stay in R2 under questions/<source>/<source_id>/, e.g.
-- questions/leetcode/two-sum/question.json, written by `pnpm scripts leetcode:backup`.
CREATE TABLE questions (
	id TEXT PRIMARY KEY,
	source TEXT NOT NULL CHECK (source IN ('leetcode', 'custom')),
	-- The question's id at its source: LeetCode's slug, e.g. two-sum.
	source_id TEXT NOT NULL,
	-- The number its source shows it under, e.g. 1 for Two Sum; null for a custom question.
	number TEXT,
	title TEXT NOT NULL,
	difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
	-- Its topics, as JSON: ["Array", "Hash Table"].
	tags TEXT NOT NULL CHECK (json_valid(tags) AND json_type(tags) = 'array'),
	-- HTML, its examples and constraints included. Images are linked by their file name in R2,
	-- next to question.json.
	statement TEXT NOT NULL,
	-- Markdown, its code included; null when it has none.
	solution TEXT,
	UNIQUE (source, source_id)
) STRICT;
