-- The interviews a candidate is invited to: one of each kind per application, the screening
-- interview after the analysis, later the technical one. The engine invites, once the stage's
-- charge is held and the plan is written; the candidate may join, and join again after a
-- dropped call, until the agent ends the interview or it expires.
--
--   status     how it got there
--   invited    the engine invited them; started_at is set when they first join
--   completed  the agent ended the call (end_reason); the charge is settled
--   expired    expires_at passed before it ended; the charge is cancelled
CREATE TABLE interviews (
	id TEXT PRIMARY KEY,
	application_id TEXT NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('screening', 'technical')),
	status TEXT NOT NULL CHECK (status IN ('invited', 'completed', 'expired')),
	-- The key, in the bucket, of the plan the agent holds the call by:
	-- interviews/<application id>/<id>/plan.json.
	plan TEXT NOT NULL,
	invited_at INTEGER NOT NULL,
	-- The last moment the candidate may join; seven days after the invitation.
	expires_at INTEGER NOT NULL,
	-- When the candidate first joined the call.
	started_at INTEGER,
	-- When it was completed or expired.
	ended_at INTEGER,
	end_reason TEXT CHECK (
		end_reason IN ('covered', 'out-of-time', 'candidate-left', 'candidate-asked')
	),
	UNIQUE (application_id, kind),
	CHECK (expires_at > invited_at),
	CHECK ((status = 'invited') = (ended_at IS NULL)),
	CHECK ((status = 'completed') = (end_reason IS NOT NULL))
) STRICT;
