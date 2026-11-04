-- The phase candidate analysis spends in is called what it is: `screening` → `analysis`. Screening
-- is the interview, whose requests are in phase `interview` under the task `screening-interview`,
-- which keeps its name.
--
-- A value's rules live in zod, so the table is made again with no CHECK: ModelUsageSchema
-- (schemas/usage.ts) already holds every count, price and cost to at least 0, on every row written and
-- read. Nothing has a foreign key to this table, so dropping it takes nothing with it. Every other
-- column is copied across as it was.
CREATE TABLE model_usage_new (
	id TEXT PRIMARY KEY,
	-- The organisation charged for it.
	org_id TEXT NOT NULL,
	job_id TEXT REFERENCES jobs (id) ON DELETE SET NULL,
	application_id TEXT REFERENCES applications (id) ON DELETE SET NULL,
	-- The agent session it was spent in. Null for the other phases, or once the session is gone.
	session_id TEXT REFERENCES agent_sessions (id) ON DELETE SET NULL,
	-- The phase it was spent in, and the task within it: analysis's github-repository, interview's
	-- interview-plan or screening-interview, assessment's assessment, agent's agent-turn.
	phase TEXT NOT NULL,
	task TEXT NOT NULL,
	provider TEXT NOT NULL,
	-- The model, by the name we call it: clef, claude-sonnet-5-5, elevenlabs/eleven-v4-turbo.
	model TEXT NOT NULL,
	-- How the request reached the model: direct, or through Anthropic's Batch API at half the
	-- cost (0018_usage_mode.sql).
	mode TEXT NOT NULL,
	input_tokens INTEGER NOT NULL,
	output_tokens INTEGER NOT NULL,
	cache_write_tokens INTEGER NOT NULL,
	cache_read_tokens INTEGER NOT NULL,
	-- The milliseconds of audio speech-to-text listened to, silences included.
	audio_ms INTEGER NOT NULL,
	-- The characters text-to-speech spoke.
	characters INTEGER NOT NULL,
	-- The model's list prices, in USD per million tokens, when the request was made.
	input_price REAL NOT NULL,
	output_price REAL NOT NULL,
	cache_write_price REAL NOT NULL,
	cache_read_price REAL NOT NULL,
	-- The model's list price for audio, in USD per minute.
	audio_price REAL NOT NULL,
	-- The model's list price for characters, in USD per 1,000.
	character_price REAL NOT NULL,
	-- What it cost, in USD: everything it used at those prices, halved for a batch.
	cost_usd REAL NOT NULL,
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
	id, org_id, job_id, application_id, session_id,
	CASE phase WHEN 'screening' THEN 'analysis' ELSE phase END,
	task, provider, model, mode,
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
