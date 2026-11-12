-- The admin's playground test calls, one row per call, each step it reached as each part of the system
-- reports it. Its rules are in PlaygroundCallSchema (schemas/playground.ts), so no CHECK.
--
--   5d1c… | user_2Z… | en | {"kind":"pipeline",…} | voice-agent-0 | 1790000000000 | 1790000004000 | …
CREATE TABLE playground_calls (
	-- The call, and its LiveKit room.
	id TEXT PRIMARY KEY,
	-- The member of our team who made it: their Clerk user id.
	created_by TEXT NOT NULL,
	-- The language it was held in: ar or en.
	locale TEXT NOT NULL,
	-- JSON: what it talked through, a pipeline or a live model.
	voice TEXT NOT NULL,
	-- The voice agent container it was seated on; null in development.
	container TEXT,
	-- When it was made, the agent's session started, the call closed and its recordings were written,
	-- in ms since the epoch; each null until it happens.
	created_at INTEGER NOT NULL,
	joined_at INTEGER,
	ended_at INTEGER,
	recorded_at INTEGER,
	-- Its final video's key in the bucket, null until it is built: playground/calls/5d1c…/final.mp4.
	video TEXT,
	-- Why building its video failed, null unless it did.
	failure TEXT
) STRICT;
