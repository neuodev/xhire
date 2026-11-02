-- What the assessment review's questions point at. The lines the editor highlights as the question
-- is asked, a JSON object, and what the answer is judged against, never said aloud:
--
--   code   {"path":"src/limiter.ts","from":42,"to":67}
--   truth  Tokens grow by the gap times the rate, with no cap.
--
-- Both null for a question that shows no code and has nothing to weigh against, as every screening
-- interview's question is; a change's question has a truth but shows no code.
ALTER TABLE interview_questions ADD COLUMN code TEXT;
ALTER TABLE interview_questions ADD COLUMN truth TEXT;
