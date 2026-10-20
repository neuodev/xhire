-- Workspaces, declared by our admins (vault_workspaces) and the same in every environment. An
-- entry is for some of them (vault_entry_workspaces), or, with none, for every workspace, unless an
-- entry of the same name for that workspace takes its place there. A pull asks for one workspace's
-- values (./start.sh: each env file its folder's), and gets, for each name, the entry for that
-- workspace, else the one for every workspace.
--
--   env    name         workspaces     value
--   local  LIVEKIT_URL  (every)        ws://localhost:7880   every workspace but agents
--   local  LIVEKIT_URL  agents         ws://livekit:7880     agents
--   local  REDIS_URL    engine, web    redis://localhost     engine and web; no one else
--
-- So an environment holds a name once for every workspace, and in any number of entries for some
-- whose workspaces do not overlap: a workspace never has two values for one name. The first is a
-- unique index; the second spans rows of vault_entry_workspaces, which no constraint can see, so
-- models/vault.ts checks it before every write.
CREATE TABLE vault_workspaces (
	-- Lower kebab-case, from a letter, e.g. "web", "engine", "job-board".
	name TEXT PRIMARY KEY CHECK (
		length(name) BETWEEN 1 AND 64
		AND name GLOB '[a-z]*'
		AND name NOT GLOB '*[^a-z0-9-]*'
	),
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- SQLite cannot drop the old UNIQUE (env, name), so the table is rebuilt, its rows copied as
-- entries for every workspace.
CREATE TABLE vault_entries_new (
	id TEXT PRIMARY KEY,
	env TEXT NOT NULL CHECK (env IN ('production', 'staging', 'local')),
	name TEXT NOT NULL CHECK (
		length(name) BETWEEN 1 AND 128
		AND name GLOB '[A-Z]*'
		AND name NOT GLOB '*[^A-Z0-9_]*'
	),
	-- Whether it is for some workspaces only (rows in vault_entry_workspaces), 0 for every one:
	-- written with those rows, in the same batch, so the index below holds an environment to one
	-- entry per name for every workspace.
	scoped INTEGER NOT NULL DEFAULT 0 CHECK (scoped IN (0, 1)),
	kind TEXT NOT NULL CHECK (kind IN ('secret', 'variable')),
	-- The value, encrypted, bound to its env and name (cipher.ts).
	sealed TEXT NOT NULL,
	note TEXT CHECK (length(note) > 0),
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	updated_by TEXT NOT NULL,
	updated_at INTEGER NOT NULL
) STRICT;

INSERT INTO vault_entries_new (
	id, env, name, scoped, kind, sealed, note, created_by, created_at, updated_by, updated_at
)
SELECT id, env, name, 0, kind, sealed, note, created_by, created_at, updated_by, updated_at
FROM vault_entries;

DROP TABLE vault_entries;

ALTER TABLE vault_entries_new RENAME TO vault_entries;

CREATE INDEX vault_entries_by_name ON vault_entries (env, name);

CREATE UNIQUE INDEX vault_entries_for_every_workspace ON vault_entries (env, name) WHERE scoped = 0;

-- The workspaces an entry is for. Removing the entry removes these; a workspace an entry is for
-- cannot be removed.
CREATE TABLE vault_entry_workspaces (
	entry_id TEXT NOT NULL REFERENCES vault_entries (id) ON DELETE CASCADE,
	workspace TEXT NOT NULL REFERENCES vault_workspaces (name),
	PRIMARY KEY (entry_id, workspace)
) STRICT;

CREATE INDEX vault_entry_workspaces_by_workspace ON vault_entry_workspaces (workspace);

-- The log, rebuilt the same way: it names the workspace a pull asked for (null for none) or our
-- admins added or removed, and records those two actions. A workspace is named, not referenced,
-- so the log outlives it.
CREATE TABLE vault_access_new (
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
			'create-workspace',
			'delete-workspace',
			'deny'
		)
	),
	user_id TEXT,
	token_id TEXT REFERENCES vault_tokens (id),
	env TEXT CHECK (env IN ('production', 'staging', 'local')),
	name TEXT,
	workspace TEXT,
	ip TEXT,
	country TEXT,
	user_agent TEXT,
	ray TEXT,
	created_at INTEGER NOT NULL,
	CHECK ((action IN ('pull', 'deny')) = (user_id IS NULL)),
	CHECK (action NOT IN ('pull', 'create-token', 'revoke-token') OR token_id IS NOT NULL),
	CHECK (action NOT IN ('create-workspace', 'delete-workspace') OR workspace IS NOT NULL)
) STRICT;

INSERT INTO vault_access_new (
	id, action, user_id, token_id, env, name, workspace, ip, country, user_agent, ray, created_at
)
SELECT id, action, user_id, token_id, env, name, NULL, ip, country, user_agent, ray, created_at
FROM vault_access;

DROP TABLE vault_access;

ALTER TABLE vault_access_new RENAME TO vault_access;

CREATE INDEX vault_access_by_time ON vault_access (created_at DESC);
CREATE INDEX vault_access_by_env ON vault_access (env, created_at DESC);
