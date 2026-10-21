-- The technical interview questions recruiters pick from, statement and solutions included,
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
	-- Its source's own write-up in Markdown; null when it has none.
	official_solution TEXT,
	UNIQUE (source, source_id)
) STRICT;

-- The solutions people posted for a question, a row each, in Markdown with their code. Indexing
-- a question again replaces its solutions, so one its source deleted is gone here too.
CREATE TABLE question_solutions (
	id TEXT PRIMARY KEY,
	question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
	-- The solution's id at its source, e.g. 3619262 on LeetCode.
	source_id TEXT NOT NULL,
	title TEXT NOT NULL,
	-- Its author's username at its source, e.g. rahulvarma5297.
	author TEXT NOT NULL,
	upvotes INTEGER NOT NULL CHECK (upvotes >= 0),
	content TEXT NOT NULL,
	UNIQUE (question_id, source_id)
) STRICT;
