-- The keys another app publishes to our blog with, through its Micropub endpoint (web's
-- /micropub): xsocial, or any Micropub client. Each acts as the member of management who made it,
-- who is the author of what it writes, and stops working when they leave management or it is
-- revoked. As the vault's (0027_vault.sql), a token is shown once, when it is made: only its
-- SHA-256 is kept, and its first characters to tell it apart. Never deleted, so the list still
-- shows a revoked one, and when it stopped.
--
--   name      hint          created_by  last_used_at   revoked_at
--   xsocial   xb_Lr7Wq0aP   user_2Z8s…  1761300000000
--   old test  xb_9dKe31Vm   user_2Z8s…                 1761200000000
CREATE TABLE blog_tokens (
	id TEXT PRIMARY KEY,
	-- Whose or what it is, e.g. "xsocial".
	name TEXT NOT NULL CHECK (length(name) > 0),
	hash TEXT NOT NULL UNIQUE,
	-- The token's start, e.g. "xb_Lr7Wq0aP", shown beside its name.
	hint TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	last_used_at INTEGER,
	revoked_by TEXT,
	revoked_at INTEGER,
	CHECK ((revoked_by IS NULL) = (revoked_at IS NULL))
) STRICT;
