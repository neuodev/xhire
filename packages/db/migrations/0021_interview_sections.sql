-- An interview's plan, as the call follows it: its sections in order, each a subset of its
-- questions in order, written with the interview when the candidate is invited. The agent marks
-- each question as it goes, so the candidate's call shows the topics and how far along it is
-- (never the questions), a dropped call resumes where it stopped, and the judge sees how long
-- each took. A section is done once every question of it is done or skipped.
--
-- The ids come from the engine's workflow, so writing the plan again, as a retry does, writes
-- the same rows. The plan in the bucket (interviews.plan) keeps the rest: follow-ups, what to
-- listen for.
CREATE TABLE interview_sections (
	id TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
	-- The section, as the interview's plan names it: resume-walkthrough, culture-fit, … Each
	-- kind of interview has its own; web names them in the candidate's language.
	name TEXT NOT NULL CHECK (length(name) > 0),
	-- Where it comes in the interview: 0 first.
	position INTEGER NOT NULL CHECK (position >= 0),
	UNIQUE (interview_id, name),
	UNIQUE (interview_id, position)
) STRICT;

-- A question of a section, and where the call stands with it:
--
--   status       started_at  ended_at
--   pending      null        null       not reached
--   in-progress  set         null       being asked
--   done         set         set
--   skipped      either      set        time ran out, or the agent moved on
CREATE TABLE interview_questions (
	id TEXT PRIMARY KEY,
	section_id TEXT NOT NULL REFERENCES interview_sections (id) ON DELETE CASCADE,
	-- Where it comes in its section: 0 first.
	position INTEGER NOT NULL CHECK (position >= 0),
	-- The question, as the agent asks it. Never shown to the candidate.
	question TEXT NOT NULL CHECK (length(question) > 0),
	-- must: always asked; if-time: asked only while time is left.
	priority TEXT NOT NULL CHECK (priority IN ('must', 'if-time')),
	-- The minutes the plan gives it.
	minutes INTEGER NOT NULL CHECK (minutes > 0),
	status TEXT NOT NULL CHECK (status IN ('pending', 'in-progress', 'done', 'skipped')),
	started_at INTEGER,
	ended_at INTEGER,
	UNIQUE (section_id, position),
	CHECK (status != 'pending' OR (started_at IS NULL AND ended_at IS NULL)),
	CHECK (status NOT IN ('in-progress', 'done') OR started_at IS NOT NULL),
	CHECK ((status IN ('done', 'skipped')) = (ended_at IS NOT NULL))
) STRICT;
