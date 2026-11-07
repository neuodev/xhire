-- The solutions a candidate wrote to the technical interview's coding question, as the
-- interviewer saved them during the call (agents/src/interview/code.ts, save-solution): the
-- simplest one first, then a better one when there is one, for whoever reviews the interview.
--
-- InterviewSolutionSchema checks each value (approach, language, length, status), not CHECKs.
--
-- One row per interview and approach: saving an approach again replaces it, so each holds the
-- latest the interviewer saw. time, space, status and notes are the interviewer's, and optional.
--
--   approach   language  code                  time        space  status      notes
--   naive      python    def two_sum(nums, …   O(n^2)      O(1)   working     NULL
--   optimized  python    def two_sum(nums, …   O(n)        O(n)   incomplete  Missed duplicates.
CREATE TABLE interview_solutions (
	interview_id TEXT NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
	approach TEXT NOT NULL,
	language TEXT NOT NULL,
	code TEXT NOT NULL,
	time TEXT,
	space TEXT,
	status TEXT,
	notes TEXT,
	saved_at INTEGER NOT NULL,
	PRIMARY KEY (interview_id, approach)
) STRICT;
