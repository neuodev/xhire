-- A vault token pulls from one environment or several: the one in a checkout's root .env pulls
-- local's settings for ./start.sh and production's for `pnpm web release`. Each token's
-- environments are rows here, the one it had copied over; a pull names the environment it wants
-- (GET /vault?env=…), and a token covering one may leave it out.
--
--   token_id  env
--   9b1e…     local
--   9b1e…     production
--   4c7d…     production    the deploy workflow's, production only
CREATE TABLE vault_token_envs (
	token_id TEXT NOT NULL REFERENCES vault_tokens (id),
	env TEXT NOT NULL CHECK (env IN ('production', 'staging', 'local')),
	PRIMARY KEY (token_id, env)
) STRICT;

INSERT INTO vault_token_envs (token_id, env)
SELECT id, env FROM vault_tokens;

ALTER TABLE vault_tokens DROP COLUMN env;
