-- Who Google (or LinkedIn) signed in from sign-in with an email that has no account yet, kept
-- while they pick the account's type (/sign-up/google), found by its cookie's SHA-256, deleted
-- once the account is made or after 10 minutes.
--
--   provider  provider_id  email            first_name  back             expires_at
--   google    1047…        galal@xhire.net  Galal       /c/jobs/so6qEt0  1761500600000
CREATE TABLE oauth_signups (
	token_hash TEXT PRIMARY KEY,
	-- "google".
	provider TEXT NOT NULL,
	-- The provider's id for them.
	provider_id TEXT NOT NULL,
	email TEXT NOT NULL,
	first_name TEXT,
	last_name TEXT,
	-- Their photo's address at the provider.
	photo TEXT,
	-- The page they came from, to return to once onboarded.
	back TEXT,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- For deleting the expired ones at each start without scanning the table.
CREATE INDEX oauth_signups_expiry ON oauth_signups (expires_at);
