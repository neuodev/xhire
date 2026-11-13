-- Everyone who signs in to Xhire: candidates, recruiters and our staff.
--
--   email             password              google_id  type       early_access
--   galal@xhire.net   pbkdf2$100000$…$…                staff      0
--   omar@xhire.net    pbkdf2$100000$…$…                recruiter  1
--   ahmed@gmail.com                         1047…      candidate  0
CREATE TABLE users (
	id TEXT PRIMARY KEY,
	-- Trimmed and lower case: "galal@xhire.net".
	email TEXT NOT NULL UNIQUE,
	-- When a code proved the email theirs; null until then.
	email_verified_at INTEGER,
	-- "pbkdf2$<iterations>$<salt>$<hash>"; null for one who signs in only with Google or LinkedIn.
	password TEXT,
	-- The provider's id for them, once linked.
	google_id TEXT UNIQUE,
	linkedin_id TEXT UNIQUE,
	first_name TEXT,
	last_name TEXT,
	-- Their photo's key in the public bucket.
	photo TEXT,
	-- "candidate", "recruiter", or "staff" for our own team, who reach /admin.
	type TEXT NOT NULL,
	-- 1 for a recruiter let in from the waitlist.
	early_access INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL
) STRICT;

-- One row per signed-in browser, found by its cookie's SHA-256. Signing out deletes it.
--
--   user_id  org_id  device            last_seen_at   expires_at
--   3f9a…    7c1d…   Chrome on macOS   1761500000000  1764092000000
CREATE TABLE sessions (
	id TEXT PRIMARY KEY,
	token_hash TEXT NOT NULL UNIQUE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- The organization they work in; null for a candidate.
	org_id TEXT,
	-- The browser and system, from its user agent: "Chrome on macOS".
	device TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	last_seen_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX sessions_user ON sessions (user_id);

-- For deleting the expired ones at each sign-in without scanning the table.
CREATE INDEX sessions_expiry ON sessions (expires_at);

-- The browsers a login code confirmed, each by its device cookie's SHA-256. One browser can be
-- confirmed for several users.
CREATE TABLE devices (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	token_hash TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, token_hash)
) STRICT;

-- The one-time codes we email, kept as a SHA-256 until used, then deleted.
--
--   user_id  purpose         attempts  expires_at
--   3f9a…    verify-email    0         1761500600000
--   3f9a…    reset-password  2         1761501200000
CREATE TABLE email_codes (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- "verify-email", "login" or "reset-password".
	purpose TEXT NOT NULL,
	hash TEXT NOT NULL,
	-- The wrong guesses so far.
	attempts INTEGER NOT NULL DEFAULT 0,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX email_codes_user ON email_codes (user_id, purpose);

-- For deleting the expired ones at each send without scanning the table.
CREATE INDEX email_codes_expiry ON email_codes (expires_at);
