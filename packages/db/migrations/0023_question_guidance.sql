-- Everything the agent holds a question by, so it reads the call's plan from D1 alone: the
-- follow-ups to dig into an answer with, and what a strong answer shows (never said aloud; for
-- judging the call later). Each a JSON array of strings, in the plan's order:
--
--   follow_ups   ["Why that way?","What would you change?"]
--   listen_for   ["Concrete numbers, and their own part in it."]
--
-- The plan in the bucket (interviews.plan) keeps the rest: Sonnet's whole answer.
ALTER TABLE interview_questions ADD COLUMN follow_ups TEXT NOT NULL DEFAULT '[]';
ALTER TABLE interview_questions ADD COLUMN listen_for TEXT NOT NULL DEFAULT '[]';
