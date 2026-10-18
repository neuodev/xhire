-- What the agent heard when it finished a question, for judging the call later: its recap of the
-- answer in one sentence, or why it skipped the question; and for each of the question's
-- listen_for points, whether the answer showed it, a JSON array:
--
--   recap   Led the refunds rewrite herself, cutting failed refunds from 4% to 0.5%.
--   heard   [{"point":"Concrete numbers","shown":true},{"point":"Her own part","shown":true}]
--
-- Both null until the question is finished.
ALTER TABLE interview_questions ADD COLUMN recap TEXT;
ALTER TABLE interview_questions ADD COLUMN heard TEXT;
