-- A call's models: each interview call (tasks screening-interview and technical-interview, in
-- phase interview) records what its speech-to-text, Claude and text-to-speech spent as the call
-- goes. ElevenLabs serves the voice models, and bills them by what they hear and say, not by
-- tokens: speech-to-text per minute of audio, text-to-speech per 1,000 characters. So a row
-- keeps those counts and their prices beside the tokens, each model filling what it bills and
-- leaving the rest 0:
--
--   90,000 ms of audio at $0.0065 a minute → 90,000 / 60,000 × 0.0065 = 0.00975 USD
--   250 characters at $0.04 per 1,000 → 250 / 1,000 × 0.04 = 0.01 USD
--
-- SQLite cannot change a CHECK in place, so the table is made again and its rows copied
-- across, as they were, with no audio and no characters (0047_assessment_evaluations.sql).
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
	phase TEXT NOT NULL CHECK (phase IN ('screening', 'interview', 'assessment', 'agent')),
	task TEXT NOT NULL,
	provider TEXT NOT NULL CHECK (provider IN ('cloudflare', 'anthropic', 'elevenlabs')),
	-- The model, by the name we call it: clef, claude-sonnet-5-5, elevenlabs/eleven-v4-turbo.
	model TEXT NOT NULL,
	-- How the request reached the model: direct, or through Anthropic's Batch API at half the
	-- cost (0018_usage_mode.sql).
	mode TEXT NOT NULL CHECK (mode IN ('direct', 'batch')),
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
	input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, 0, 0,
	input_price, output_price, cache_write_price, cache_read_price, 0, 0,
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
