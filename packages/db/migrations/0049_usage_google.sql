-- Google serves a call's speech-to-text too (google/gemini-3.5-transcribe-live), so a call's usage
-- may name it as its provider.
--
-- SQLite cannot change a CHECK in place, so each new provider meant making this table again. This
-- is the last time: its phase, provider and mode no longer have a CHECK, and ModelUsageSchema
-- (schemas/usage.ts) alone says what they may be, on every row written and read. A new value is
-- then a change to that schema's list, with no migration. The rows are copied across as they were.
CREATE TABLE model_usage_new (
	id TEXT PRIMARY KEY,
	-- The organisation charged for it.
	org_id TEXT NOT NULL,
	job_id TEXT REFERENCES jobs (id) ON DELETE SET NULL,
	application_id TEXT REFERENCES applications (id) ON DELETE SET NULL,
	-- The agent session it was spent in; null for the other phases, or once the session is gone.
	session_id TEXT REFERENCES agent_sessions (id) ON DELETE SET NULL,
	-- The phase it was spent in, and the task within it: screening's github-repository,
	-- interview's interview-plan or screening-interview, assessment's assessment, agent's
	-- agent-turn.
	phase TEXT NOT NULL,
	task TEXT NOT NULL,
	provider TEXT NOT NULL,
	-- The model, by the name we call it: clef, claude-sonnet-5-5, elevenlabs/eleven-v4-turbo.
	model TEXT NOT NULL,
	-- How the request reached the model: direct, or through Anthropic's Batch API at half the
	-- cost (0018_usage_mode.sql).
	mode TEXT NOT NULL,
	input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
	output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
	cache_write_tokens INTEGER NOT NULL CHECK (cache_write_tokens >= 0),
	cache_read_tokens INTEGER NOT NULL CHECK (cache_read_tokens >= 0),
	-- The milliseconds of audio speech-to-text listened to, silences included.
	audio_ms INTEGER NOT NULL CHECK (audio_ms >= 0),
	-- The characters text-to-speech spoke.
	characters INTEGER NOT NULL CHECK (characters >= 0),
	-- The model's list prices, in USD per million tokens, when the request was made.
	input_price REAL NOT NULL CHECK (input_price >= 0),
	output_price REAL NOT NULL CHECK (output_price >= 0),
	cache_write_price REAL NOT NULL CHECK (cache_write_price >= 0),
	cache_read_price REAL NOT NULL CHECK (cache_read_price >= 0),
	-- The model's list price for audio, in USD per minute.
	audio_price REAL NOT NULL CHECK (audio_price >= 0),
	-- The model's list price for characters, in USD per 1,000.
	character_price REAL NOT NULL CHECK (character_price >= 0),
	-- What it cost, in USD: everything it used at those prices, halved for a batch.
	cost_usd REAL NOT NULL CHECK (cost_usd >= 0),
	-- The key, in the bucket, of the text the model read: prompts/<application id>/….txt.
	prompt TEXT,
	created_at INTEGER NOT NULL
) STRICT;

INSERT INTO model_usage_new (
	id, org_id, job_id, application_id, session_id, phase, task, provider, model, mode,
	input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, audio_ms, characters,
	input_price, output_price, cache_write_price, cache_read_price, audio_price, character_price,
	cost_usd, prompt, created_at
)
SELECT
	id, org_id, job_id, application_id, session_id, phase, task, provider, model, mode,
	input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, audio_ms, characters,
	input_price, output_price, cache_write_price, cache_read_price, audio_price, character_price,
	cost_usd, prompt, created_at
FROM model_usage;

DROP TABLE model_usage;

ALTER TABLE model_usage_new RENAME TO model_usage;

-- An organisation's costs over time, for billing.
CREATE INDEX model_usage_by_org ON model_usage (org_id, created_at);

-- An application's costs.
CREATE INDEX model_usage_by_application ON model_usage (application_id);

-- A session's costs.
CREATE INDEX model_usage_by_session ON model_usage (session_id);
