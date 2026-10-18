-- What the agent notes during an interview, for judging the call later: something the candidate
-- said worth keeping, a claim to weigh, a moment that stood out. Never shown to the candidate.
-- Each note is about the question being asked when it was taken, or the interview as a whole.
CREATE TABLE interview_notes (
	id TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
	-- The question it is about; null for the interview as a whole.
	question_id TEXT REFERENCES interview_questions (id) ON DELETE CASCADE,
	-- The note, in the agent's words.
	text TEXT NOT NULL CHECK (length(text) > 0),
	created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX interview_notes_interview ON interview_notes (interview_id, created_at);
