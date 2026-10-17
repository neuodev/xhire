-- The credit ledger: every movement of an organisation's credit, one row each, never deleted.
-- An organisation's balance is worked out from its rows, never stored beside them, so the two
-- cannot disagree. Amounts are whole piastres (100 to the pound), signed: +50000 adds 500 EGP,
-- -800 takes 8 EGP.
--
--   kind      source          amount  status
--   purchase  gateway         > 0     pending → settled | cancelled  credit bought online
--   grant     admin, system   > 0     settled                        free credit
--   charge    system          < 0     pending → settled | cancelled  a candidate through a stage
--
-- A charge is held when its candidate enters a stage (pending: the credit is set aside, so
-- candidates entering together cannot spend the same credit twice), settled when the stage is
-- done, and cancelled, freeing the credit, when the stage cannot be done.
--
--   balance    the settled rows, added up
--   held       the pending charges
--   available  balance - held: what a new charge can take
--
--   +50000 granted, -800 settled, -6000 pending
--   → balance 49,200, held 6,000, available 43,200
CREATE TABLE transactions (
	id TEXT PRIMARY KEY,
	org_id TEXT NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('purchase', 'grant', 'charge')),
	-- Who moved the credit: a payment gateway, our system, or one of our admins.
	source TEXT NOT NULL CHECK (source IN ('gateway', 'system', 'admin')),
	status TEXT NOT NULL CHECK (status IN ('pending', 'settled', 'cancelled')),
	amount INTEGER NOT NULL CHECK (amount != 0),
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
	stage TEXT CHECK (
		stage IN ('candidate-analysis', 'screening-interview', 'assessment', 'technical-interview')
	),
	created_at INTEGER NOT NULL,
	-- When it stopped being pending: settled or cancelled. A grant is settled when it is made.
	resolved_at INTEGER,
	CHECK ((kind = 'charge') = (amount < 0)),
	CHECK ((kind = 'purchase') = (source = 'gateway')),
	CHECK (kind != 'charge' OR source = 'system'),
	CHECK (kind != 'grant' OR status = 'settled'),
	CHECK ((source = 'gateway') = (gateway IS NOT NULL AND gateway_reference IS NOT NULL)),
	CHECK ((source = 'admin') = (actor_id IS NOT NULL AND note IS NOT NULL)),
	CHECK ((kind = 'charge') = (stage IS NOT NULL)),
	CHECK (kind = 'charge' OR (job_id IS NULL AND application_id IS NULL)),
	CHECK ((status = 'pending') = (resolved_at IS NULL))
) STRICT;

-- An organisation's ledger over time: its balance, its history, its usage.
CREATE INDEX transactions_by_org ON transactions (org_id, created_at);

-- A candidate is charged once per stage, however often the engine retries; a cancelled charge
-- frees the stage to be charged again.
CREATE UNIQUE INDEX transactions_charge ON transactions (application_id, stage)
WHERE kind = 'charge' AND status != 'cancelled';

-- A payment is credited once, however often its gateway calls back.
CREATE UNIQUE INDEX transactions_payment ON transactions (gateway, gateway_reference)
WHERE source = 'gateway';
