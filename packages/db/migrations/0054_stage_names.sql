-- The stages get one word each, the words the workflows already call them:
--
--   candidate-analysis   → analysis
--   screening-interview  → screening
--   assessment           → assessment
--   technical-interview  → technical
--
-- SQLite cannot change a CHECK in place, so both tables holding a stage are made again, copied across
-- with the new names. Neither has a CHECK any more: TransactionSchema (schemas/transactions.ts) and
-- CapsSchema (schemas/budgets.ts) alone say what their values may be. Nor does agent_events, below. A
-- call's task (screening-interview, in model_usage) is not a stage and keeps its name.
CREATE TABLE transactions_new (
	id TEXT PRIMARY KEY,
	org_id TEXT NOT NULL,
	kind TEXT NOT NULL,
	-- Who moved the credit: a payment gateway, our system, or one of our admins.
	source TEXT NOT NULL,
	status TEXT NOT NULL,
	amount INTEGER NOT NULL,
	-- The gateway a purchase went through (e.g. paymob), and the payment's id there.
	gateway TEXT,
	gateway_reference TEXT,
	-- The admin who gave a grant, and why.
	actor_id TEXT,
	note TEXT,
	-- What a charge was for: the candidate's application, its job, and the stage. Deleting the
	-- application or the job keeps the charge, unlinked, so the organisation's ledger stays whole.
	job_id TEXT REFERENCES jobs (id) ON DELETE SET NULL,
	application_id TEXT REFERENCES applications (id) ON DELETE SET NULL,
	stage TEXT,
	created_at INTEGER NOT NULL,
	-- When it stopped being pending: settled or cancelled. A grant is settled when it is made.
	resolved_at INTEGER
) STRICT;

INSERT INTO transactions_new (
	id, org_id, kind, source, status, amount, gateway, gateway_reference, actor_id, note, job_id,
	application_id, stage, created_at, resolved_at
)
SELECT
	id, org_id, kind, source, status, amount, gateway, gateway_reference, actor_id, note, job_id,
	application_id,
	CASE stage
		WHEN 'candidate-analysis' THEN 'analysis'
		WHEN 'screening-interview' THEN 'screening'
		WHEN 'technical-interview' THEN 'technical'
		ELSE stage
	END,
	created_at, resolved_at
FROM transactions;

DROP TABLE transactions;

ALTER TABLE transactions_new RENAME TO transactions;

-- An organisation's ledger over time: its balance, its history, its usage.
CREATE INDEX transactions_by_org ON transactions (org_id, created_at);

-- A candidate is charged once per stage, however often the engine retries; a cancelled charge
-- frees the stage to be charged again.
CREATE UNIQUE INDEX transactions_charge ON transactions (application_id, stage)
WHERE kind = 'charge' AND status != 'cancelled';

-- A payment is credited once, however often its gateway calls back.
CREATE UNIQUE INDEX transactions_payment ON transactions (gateway, gateway_reference)
WHERE source = 'gateway';

-- A job's charges for one stage, counted against its cap.
CREATE INDEX transactions_by_job_stage ON transactions (job_id, stage) WHERE kind = 'charge';

-- An application's charges, cancelled ones too, which transactions_charge leaves out: a fresh run
-- of the application workflow reads them to rebuild its Temporal state (Applications.getFullState).
CREATE INDEX transactions_by_application ON transactions (application_id, stage)
WHERE kind = 'charge';

CREATE TABLE job_budgets_new (
	job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
	stage TEXT NOT NULL,
	-- 0 takes no one through the stage.
	max_candidates INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (job_id, stage)
) STRICT;

INSERT INTO job_budgets_new (job_id, stage, max_candidates, updated_at)
SELECT
	job_id,
	CASE stage
		WHEN 'candidate-analysis' THEN 'analysis'
		WHEN 'screening-interview' THEN 'screening'
		WHEN 'technical-interview' THEN 'technical'
		ELSE stage
	END,
	max_candidates, updated_at
FROM job_budgets;

DROP TABLE job_budgets;

ALTER TABLE job_budgets_new RENAME TO job_budgets;

-- A job block keeps its budget's caps by stage, and a tool's input and output can name them, all
-- parsed strictly when read back, so a session saved under the old names would no longer open. Only
-- these kinds: what the people in a session wrote stays as they wrote it. Made again as well, with no
-- CHECK: AgentEventSchema (schemas/agents.ts) alone says what its seq and kind may be.
CREATE TABLE agent_events_new (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL REFERENCES agent_sessions (id) ON DELETE CASCADE,
	-- Its place in the session, from 1; the workflow counts them, so a retried write keeps its own.
	seq INTEGER NOT NULL,
	kind TEXT NOT NULL,
	-- The block, as JSON whose shape its kind decides (see schemas/agents.ts).
	body TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	UNIQUE (session_id, seq)
) STRICT;

INSERT INTO agent_events_new (id, session_id, seq, kind, body, created_at)
SELECT
	id, session_id, seq, kind,
	CASE
		WHEN kind IN ('job', 'tool-call', 'tool-result') THEN replace(
			replace(replace(body, 'candidate-analysis', 'analysis'), 'screening-interview', 'screening'),
			'technical-interview',
			'technical'
		)
		ELSE body
	END,
	created_at
FROM agent_events;

DROP TABLE agent_events;

ALTER TABLE agent_events_new RENAME TO agent_events;
