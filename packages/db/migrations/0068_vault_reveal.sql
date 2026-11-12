-- The vault's log records a new action, reveal: an admin read a secret's value on /admin/vault. Its
-- action, environment and the rules tying an action to who did it now live in zod
-- (VaultAccessRowSchema, schemas/vault.ts), which every write to the log parses through, so the
-- table is rebuilt without its CHECKs, its rows copied as they are.
--
--   a1b2… | reveal | user_2Z… | NULL | production | DIGITALOCEAN_TOKEN | NULL | 197.34.1.20 | EG | …
CREATE TABLE vault_access_new (
	id TEXT PRIMARY KEY,
	action TEXT NOT NULL,
	user_id TEXT,
	token_id TEXT REFERENCES vault_tokens (id),
	env TEXT,
	name TEXT,
	workspace TEXT,
	ip TEXT,
	country TEXT,
	user_agent TEXT,
	ray TEXT,
	created_at INTEGER NOT NULL
) STRICT;

INSERT INTO vault_access_new (
	id, action, user_id, token_id, env, name, workspace, ip, country, user_agent, ray, created_at
)
SELECT id, action, user_id, token_id, env, name, workspace, ip, country, user_agent, ray, created_at
FROM vault_access;

DROP TABLE vault_access;

ALTER TABLE vault_access_new RENAME TO vault_access;

CREATE INDEX vault_access_by_time ON vault_access (created_at DESC);
CREATE INDEX vault_access_by_env ON vault_access (env, created_at DESC);
