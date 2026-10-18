-- The agent phase: each turn of a recruiter's session with our agent is a request to Sonnet,
-- spent in phase agent, task agent-turn, and kept against its session (session_id), as
-- screening's and the interview's are against their application.
--
-- SQLite cannot change a CHECK in place, so the table is made again and its rows copied
-- across, as they were.
CREATE TABLE model_usage_new (
	id TEXT PRIMARY KEY,
	-- The organisation charged for it.
	org_id TEXT NOT NULL,
	job_id TEXT REFERENCES jobs (id) ON DELETE SET NULL,
	application_id TEXT REFERENCES applications (id) ON DELETE SET NULL,
	-- The agent session it was spent in; null for the other phases, or once the session is gone.
	session_id TEXT REFERENCES agent_sessions (id) ON DELETE SET NULL,
	-- The phase it was spent in, and the task within it: screening's github-repository,
	-- interview's interview-plan, agent's agent-turn.
	phase TEXT NOT NULL CHECK (phase IN ('screening', 'interview', 'agent')),
	task TEXT NOT NULL,
	provider TEXT NOT NULL CHECK (provider IN ('cloudflare', 'anthropic')),
	-- The model, by the name we call it: clef, claude-sonnet-5-5.
	model TEXT NOT NULL,
	-- How the request reached the model: direct, or through Anthropic's Batch API at half the
	-- cost (0018_usage_mode.sql).
	mode TEXT NOT NULL CHECK (mode IN ('direct', 'batch')),
	input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
	output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
	cache_write_tokens INTEGER NOT NULL CHECK (cache_write_tokens >= 0),
	cache_read_tokens INTEGER NOT NULL CHECK (cache_read_tokens >= 0),
	-- The model's list prices, in USD per million tokens, when the request was made.
	input_price REAL NOT NULL CHECK (input_price >= 0),
	output_price REAL NOT NULL CHECK (output_price >= 0),
	cache_write_price REAL NOT NULL CHECK (cache_write_price >= 0),
	cache_read_price REAL NOT NULL CHECK (cache_read_price >= 0),
	-- What it cost, in USD: the tokens at those prices, halved for a batch.
	cost_usd REAL NOT NULL CHECK (cost_usd >= 0),
	-- The key, in the bucket, of the text the model read: prompts/<application id>/….txt.
	prompt TEXT,
	created_at INTEGER NOT NULL
) STRICT;

INSERT INTO model_usage_new (
	id, org_id, job_id, application_id, phase, task, provider, model, mode, input_tokens,
	output_tokens, cache_write_tokens, cache_read_tokens, input_price, output_price,
	cache_write_price, cache_read_price, cost_usd, prompt, created_at
)
SELECT
	id, org_id, job_id, application_id, phase, task, provider, model, mode, input_tokens,
	output_tokens, cache_write_tokens, cache_read_tokens, input_price, output_price,
	cache_write_price, cache_read_price, cost_usd, prompt, created_at
FROM model_usage;

DROP TABLE model_usage;

ALTER TABLE model_usage_new RENAME TO model_usage;

-- An organisation's costs over time, for billing.
CREATE INDEX model_usage_by_org ON model_usage (org_id, created_at);

-- An application's costs.
CREATE INDEX model_usage_by_application ON model_usage (application_id);

-- A session's costs.
CREATE INDEX model_usage_by_session ON model_usage (session_id);
