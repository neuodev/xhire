-- What the interview lifecycle reads (docs/interview/lifecycle/data.md): how far a candidate got,
-- each instance of the call's room, and `dormant` in place of `expired`.
--
--   opened_at    first opened the interview's page
--   joined_at    first connected to the call: what started_at held until now
--   rejoined_at  connected again, the latest time
--   started_at   the first question began, and nothing less
--   left_at      the last time the engine found them gone
--
-- SQLite cannot change a CHECK, so the table is made again, and its rules move to
-- InterviewSchema (schemas/interviews.ts). Dropping it would delete every row of the tables below,
-- as they cascade from it and a foreign key's action still runs inside a drop. So each is made again
-- too, pointing at the new tables, before the old ones go, in order, children first. Theirs move to
-- zod as well: InterviewQuestionSchema, InterviewSectionSchema and InterviewNoteSchema.
CREATE TABLE interviews_new (
	id TEXT PRIMARY KEY,
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	status TEXT NOT NULL,
	-- The key, in the bucket, of the plan the agent holds the call by:
	-- interviews/<application id>/<id>/plan.json.
	plan TEXT NOT NULL,
	invited_at INTEGER NOT NULL,
	-- The last moment the candidate may join. It moves: a call holds it open, and so does the first
	-- question.
	expires_at INTEGER NOT NULL,
	opened_at INTEGER,
	joined_at INTEGER,
	rejoined_at INTEGER,
	started_at INTEGER,
	left_at INTEGER,
	-- When it was completed or went dormant.
	ended_at INTEGER,
	end_reason TEXT,
	UNIQUE (application_id, kind)
) STRICT;

-- Connecting takes opening the page, so opened_at is at most the first connect, though how long
-- before it nothing says. started_at comes from the earliest question, and stays null without one.
INSERT INTO interviews_new (
	id, application_id, kind, status, plan, invited_at, expires_at, opened_at, joined_at, started_at,
	ended_at, end_reason
)
SELECT
	id, application_id, kind,
	CASE status WHEN 'expired' THEN 'dormant' ELSE status END,
	plan, invited_at, expires_at, started_at, started_at,
	(
		SELECT min(question.started_at)
		FROM interview_questions AS question
		JOIN interview_sections AS section ON section.id = question.section_id
		WHERE section.interview_id = interviews.id
	),
	ended_at, end_reason
FROM interviews;

CREATE TABLE interview_sections_new (
	id TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews_new (id) ON DELETE CASCADE,
	-- The section, as the interview's plan names it: resume-walkthrough, culture-fit, … Each
	-- kind of interview has its own; web names them in the candidate's language.
	name TEXT NOT NULL,
	-- Where it comes in the interview: 0 first.
	position INTEGER NOT NULL,
	UNIQUE (interview_id, name),
	UNIQUE (interview_id, position)
) STRICT;

INSERT INTO interview_sections_new (id, interview_id, name, position)
SELECT id, interview_id, name, position FROM interview_sections;

CREATE TABLE interview_questions_new (
	id TEXT PRIMARY KEY,
	section_id TEXT NOT NULL REFERENCES interview_sections_new (id) ON DELETE CASCADE,
	-- Where it comes in its section: 0 first.
	position INTEGER NOT NULL,
	-- The question, as the agent asks it. Never shown to the candidate.
	question TEXT NOT NULL,
	-- must: always asked; if-time: asked only while time is left.
	priority TEXT NOT NULL,
	-- The minutes the plan gives it.
	minutes INTEGER NOT NULL,
	status TEXT NOT NULL,
	started_at INTEGER,
	ended_at INTEGER,
	-- The follow-ups the agent digs in with, and what a strong answer shows, each a JSON list.
	follow_ups TEXT NOT NULL DEFAULT '[]',
	listen_for TEXT NOT NULL DEFAULT '[]',
	-- The agent's recap of the answer, and each listen-for point the answer showed, as JSON.
	recap TEXT,
	heard TEXT,
	-- The lines of the repository it shows, as JSON, and what the answer is judged against.
	code TEXT,
	truth TEXT,
	UNIQUE (section_id, position)
) STRICT;

INSERT INTO interview_questions_new (
	id, section_id, position, question, priority, minutes, status, started_at, ended_at, follow_ups,
	listen_for, recap, heard, code, truth
)
SELECT
	id, section_id, position, question, priority, minutes, status, started_at, ended_at, follow_ups,
	listen_for, recap, heard, code, truth
FROM interview_questions;

CREATE TABLE interview_notes_new (
	id TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews_new (id) ON DELETE CASCADE,
	-- The question it is about; null for the interview as a whole.
	question_id TEXT REFERENCES interview_questions_new (id) ON DELETE CASCADE,
	-- The note, in the agent's words.
	text TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

INSERT INTO interview_notes_new (id, interview_id, question_id, text, created_at)
SELECT id, interview_id, question_id, text, created_at FROM interview_notes;

CREATE TABLE interview_code_new (
	interview_id TEXT NOT NULL REFERENCES interviews_new (id) ON DELETE CASCADE,
	language TEXT NOT NULL,
	code TEXT NOT NULL,
	saved_at INTEGER NOT NULL,
	PRIMARY KEY (interview_id, language)
) STRICT;

INSERT INTO interview_code_new (interview_id, language, code, saved_at)
SELECT interview_id, language, code, saved_at FROM interview_code;

CREATE TABLE interview_snapshots_new (
	id TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews_new (id) ON DELETE CASCADE,
	language TEXT NOT NULL,
	code TEXT NOT NULL,
	taken_at INTEGER NOT NULL
) STRICT;

INSERT INTO interview_snapshots_new (id, interview_id, language, code, taken_at)
SELECT id, interview_id, language, code, taken_at FROM interview_snapshots;

DROP TABLE interview_notes;
DROP TABLE interview_questions;
DROP TABLE interview_sections;
DROP TABLE interview_code;
DROP TABLE interview_snapshots;
DROP TABLE interviews;

ALTER TABLE interviews_new RENAME TO interviews;
ALTER TABLE interview_sections_new RENAME TO interview_sections;
ALTER TABLE interview_questions_new RENAME TO interview_questions;
ALTER TABLE interview_notes_new RENAME TO interview_notes;
ALTER TABLE interview_code_new RENAME TO interview_code;
ALTER TABLE interview_snapshots_new RENAME TO interview_snapshots;

CREATE INDEX interview_notes_interview ON interview_notes (interview_id, created_at);
CREATE INDEX interview_snapshots_interview ON interview_snapshots (interview_id, taken_at);

-- One row per instance of the interview's room: the agent writes it as the call opens, every 30
-- seconds while it lasts, and as it closes. A close_reason left null means the process died. The
-- time talked is seen_at − opened_at, summed over the interview's rows.
CREATE TABLE interview_sessions (
	-- LiveKit's id for this instance of the room (RM_…): the room itself is the interview's id, and
	-- closes when the call ends, so joining again opens another.
	room_sid TEXT PRIMARY KEY,
	interview_id TEXT NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
	opened_at INTEGER NOT NULL,
	seen_at INTEGER NOT NULL,
	close_reason TEXT
) STRICT;

CREATE INDEX interview_sessions_interview ON interview_sessions (interview_id, opened_at);
