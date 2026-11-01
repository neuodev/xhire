-- The code a candidate writes during their technical interview: as it is now, which brings the
-- editor back when they rejoin, and its snapshots, the moments worth judging the call by.
--
-- CodeSchema checks its language and length, not CHECKs, so a language we add needs no migration.
--
-- interview_code: one row per interview and language, saved while they type and with every
-- snapshot, so switching back restores a language's code. The row saved last is the language open.
--
--   language  code                saved_at
--   python    def two_sum(nums):  1761500005000
--   go        func twoSum() {}    1761500042000  (open)
CREATE TABLE interview_code (
	interview_id TEXT NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
	language TEXT NOT NULL,
	code TEXT NOT NULL,
	saved_at INTEGER NOT NULL,
	PRIMARY KEY (interview_id, language)
) STRICT;

-- interview_snapshots: the code each time the candidate paused typing. One identical to the
-- latest moves that one's taken_at forward instead, so its time is the last moment the code
-- stood so.
--
--   language  code                        taken_at
--   python    def two_sum(nums):          1761500005000
--   python    def two_sum(nums, target):  1761500042000
CREATE TABLE interview_snapshots (
	id TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
	language TEXT NOT NULL,
	code TEXT NOT NULL,
	taken_at INTEGER NOT NULL
) STRICT;

CREATE INDEX interview_snapshots_interview ON interview_snapshots (interview_id, taken_at);
