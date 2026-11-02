-- The code a question's editor opens with, per language: its signature and the types it needs.
-- Keyed by question and language, so one language's template is one lookup. Languages are
-- checked by QuestionTemplatesSchema.
--
--   question_id  language  code
--   <two-sum>    python    class Solution:\n    def twoSum(self, nums: list[int], ...
CREATE TABLE question_templates (
	question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
	language TEXT NOT NULL,
	code TEXT NOT NULL,
	PRIMARY KEY (question_id, language)
) STRICT;
