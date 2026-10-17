-- What each request to a model cost: one row per request, so a step that asks several models
-- (Clef and, soon, Claude) has a row for each. The source of our true cost, and of what each
-- organisation is charged. The prices are the ones billed when the request was made, so a
-- later change of price leaves past rows as they were.
--
-- A row outlives what it was spent on: deleting an application, or its job, keeps the row,
-- unlinked, so an organisation's costs stay whole.
CREATE TABLE model_usage (
	id TEXT PRIMARY KEY,
	-- The organisation charged for it.
	org_id TEXT NOT NULL,
	job_id TEXT REFERENCES jobs (id) ON DELETE SET NULL,
	application_id TEXT REFERENCES applications (id) ON DELETE SET NULL,
	-- The application's phase it was spent in, and the task within it: screening's
	-- github-repository. Tasks are validated by the db's schema, not here, as they grow.
	phase TEXT NOT NULL CHECK (phase IN ('screening')),
	task TEXT NOT NULL,
	provider TEXT NOT NULL CHECK (provider IN ('cloudflare', 'anthropic')),
	-- The model, by the name we call it: clef, claude-sonnet-5-5.
	model TEXT NOT NULL,
	input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
	output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
	cache_write_tokens INTEGER NOT NULL CHECK (cache_write_tokens >= 0),
	cache_read_tokens INTEGER NOT NULL CHECK (cache_read_tokens >= 0),
	-- The prices billed, in USD per million tokens, any discount (Anthropic's Batch API) applied.
	input_price REAL NOT NULL CHECK (input_price >= 0),
	output_price REAL NOT NULL CHECK (output_price >= 0),
	cache_write_price REAL NOT NULL CHECK (cache_write_price >= 0),
	cache_read_price REAL NOT NULL CHECK (cache_read_price >= 0),
	-- What it cost, in USD: the tokens at those prices, worked out once, for billing to sum.
	cost_usd REAL NOT NULL CHECK (cost_usd >= 0),
	-- The key, in the bucket, of the text the model read: prompts/<application id>/….txt.
	prompt TEXT,
	created_at INTEGER NOT NULL
) STRICT;

-- An organisation's costs over time, for billing.
CREATE INDEX model_usage_by_org ON model_usage (org_id, created_at);

-- An application's costs.
CREATE INDEX model_usage_by_application ON model_usage (application_id);
