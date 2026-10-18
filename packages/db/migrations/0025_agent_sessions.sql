-- A recruiter's conversations with our agent, each run by one Temporal workflow (agent-<id>).
-- A session is its recruiter's alone, within their organisation, and about whatever they bring
-- up: a job they are looking at comes in as an event of its own (kind job), not as the
-- session's.
CREATE TABLE agent_sessions (
	id TEXT PRIMARY KEY,
	org_id TEXT NOT NULL,
	-- The recruiter talking to the agent.
	user_id TEXT NOT NULL,
	-- What the history lists it as; null until the agent names it after the first exchange.
	title TEXT CHECK (length(title) > 0),
	created_at INTEGER NOT NULL,
	-- The time of its latest event, which orders the history.
	updated_at INTEGER NOT NULL
) STRICT;

-- A recruiter's sessions, the latest first.
CREATE INDEX agent_sessions_by_user ON agent_sessions (org_id, user_id, updated_at DESC);

-- Everything said and done in a session, in order: a stream of events, each one block of the
-- conversation. The agent's history for the model is rebuilt from them: its consecutive
-- assistant-side events (thinking, text, tool calls) form one assistant message, and the
-- recruiter-side ones (the job they are looking at, their message, tool results) one user
-- message.
--
--   seq  kind               body
--   1    job                {"job":{"id":"…","status":"draft","role":"Staff Engineer",…}}
--   2    user-message       {"text":"Publish this job"}
--   3    thinking           {"text":"The draft has every field…","signature":"Eq…"}
--   4    tool-call          {"callId":"toolu_01","tool":"publish-job","input":{"jobId":"…"}}
--   5    decision           {"callId":"toolu_01","approved":true}
--   6    tool-result        {"callId":"toolu_01","output":{"link":"…"},"failed":false}
--   7    assistant-message  {"text":"It's live: …"}
CREATE TABLE agent_events (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL REFERENCES agent_sessions (id) ON DELETE CASCADE,
	-- Its place in the session, from 1; the workflow counts them, so a retried write keeps its own.
	seq INTEGER NOT NULL CHECK (seq > 0),
	kind TEXT NOT NULL CHECK (
		kind IN (
			'job',
			'user-message',
			'assistant-message',
			'thinking',
			'redacted-thinking',
			'tool-call',
			'tool-result',
			'decision',
			'error'
		)
	),
	-- The block, as JSON whose shape its kind decides (see schemas/agents.ts).
	body TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	UNIQUE (session_id, seq)
) STRICT;
