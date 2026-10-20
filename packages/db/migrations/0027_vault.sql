-- Our vault: the settings every environment of ours runs with, kept in one place and managed from
-- /admin/vault. Numbered after the agent's migrations (0018–0026), which reach main on their own
-- branch.
--
-- An entry is a secret (an API key, a signing secret) or a variable (a URL, an id). Both are kept
-- encrypted (AES-256-GCM under VAULT_KEY, a Worker secret), so the database alone reveals
-- nothing; the admin pages show a variable's value, never a secret's. A secret leaves the vault
-- only through a token's pull, as ./start.sh fetches local settings.
--
--   env         name               kind      sealed
--   local       ANTHROPIC_API_KEY  secret    "3q2+7w….Yk9…"
--   production  APP_URL            variable  "h8Zk….QmV…"
CREATE TABLE vault_entries (
	id TEXT PRIMARY KEY,
	env TEXT NOT NULL CHECK (env IN ('production', 'staging', 'local')),
	-- As an env file names it: upper case letters, digits and underscores, from a letter.
	name TEXT NOT NULL CHECK (
		length(name) BETWEEN 1 AND 128
		AND name GLOB '[A-Z]*'
		AND name NOT GLOB '*[^A-Z0-9_]*'
	),
	kind TEXT NOT NULL CHECK (kind IN ('secret', 'variable')),
	-- The value, encrypted: base64 IV, a dot, base64 ciphertext and tag. Bound to its env and
	-- name, so a value copied into another row does not decrypt.
	sealed TEXT NOT NULL,
	-- What it is for, or where it came from.
	note TEXT CHECK (length(note) > 0),
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	updated_by TEXT NOT NULL,
	updated_at INTEGER NOT NULL,
	UNIQUE (env, name)
) STRICT;

-- The keys that pull an environment's entries, as ./start.sh does for local. A token is shown
-- once, when it is made; only its SHA-256 is kept, and its first characters to tell it apart.
-- Never deleted, so the log keeps naming it: a revoked token stops working.
CREATE TABLE vault_tokens (
	id TEXT PRIMARY KEY,
	-- Whose or what it is, e.g. "Ahmed's laptop".
	name TEXT NOT NULL CHECK (length(name) > 0),
	env TEXT NOT NULL CHECK (env IN ('production', 'staging', 'local')),
	hash TEXT NOT NULL UNIQUE,
	-- The token's start, e.g. "xv_3fA9kQ2z", shown beside its name.
	hint TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	last_used_at INTEGER,
	revoked_by TEXT,
	revoked_at INTEGER,
	CHECK ((revoked_by IS NULL) = (revoked_at IS NULL))
) STRICT;

-- Every access to the vault in the last 30 days, one row each: who (an admin, or a token), what
-- they did, to which entry, and from where. Written in the same batch as the change it records,
-- and before any value is read, so nothing reaches anyone unlogged; each such batch also deletes
-- the rows older than 30 days (models/vault.ts, LOG_RETENTION_DAYS).
--
--   action        user_id     token_id  env         name               ip
--   view          user_2Z8s…            production                     197.34.1.20
--   create        user_2Z8s…            local       ANTHROPIC_API_KEY  197.34.1.20
--   create-token  user_2Z8s…  9b1e…     local                          197.34.1.20
--   pull                      9b1e…     local       ANTHROPIC_API_KEY  41.233.5.7
--   deny                                                               185.220.101.4
CREATE TABLE vault_access (
	id TEXT PRIMARY KEY,
	action TEXT NOT NULL CHECK (
		action IN (
			'view',
			'pull',
			'create',
			'update',
			'generate',
			'delete',
			'create-token',
			'revoke-token',
			'deny'
		)
	),
	-- The admin who did it, from the admin pages; null for a pull or a denial, which a token did.
	user_id TEXT,
	-- The token: the one that pulled, the revoked one a denial refused (null for an unknown one),
	-- or the one an admin made or revoked.
	token_id TEXT REFERENCES vault_tokens (id),
	env TEXT CHECK (env IN ('production', 'staging', 'local')),
	-- The entry, by name, so the row outlives the entry.
	name TEXT,
	-- Where the request came from, as Cloudflare saw it: the client's IP, its country (ISO code),
	-- its user agent, and the request's ray id to find it in Cloudflare's logs.
	ip TEXT,
	country TEXT,
	user_agent TEXT,
	ray TEXT,
	created_at INTEGER NOT NULL,
	CHECK ((action IN ('pull', 'deny')) = (user_id IS NULL)),
	CHECK (action NOT IN ('pull', 'create-token', 'revoke-token') OR token_id IS NOT NULL)
) STRICT;

-- The log, newest first, and filtered by environment.
CREATE INDEX vault_access_by_time ON vault_access (created_at DESC);
CREATE INDEX vault_access_by_env ON vault_access (env, created_at DESC);
