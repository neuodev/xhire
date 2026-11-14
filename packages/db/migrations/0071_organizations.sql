-- The companies that hire on Xhire, each its recruiters' workspace.
--
--   name    website            size    early_access
--   Xhire   https://xhire.net  11-50   1
CREATE TABLE organizations (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	-- "https://xhire.net"; null when they gave none.
	website TEXT,
	-- How many people work there, as a range: "11-50".
	size TEXT NOT NULL,
	-- 1 once we let the company in from the waitlist, which lets in all its members.
	early_access INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL
) STRICT;

-- Who works in each company: an admin also runs its team.
--
--   org_id  user_id  role
--   7c1d…   3f9a…    admin
--   7c1d…   8b2e…    member
CREATE TABLE members (
	org_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- "admin" or "member".
	role TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (org_id, user_id)
) STRICT;

-- For a user's companies, read with their session.
CREATE INDEX members_user ON members (user_id);

-- The emailed invitations to join a company, one per email, until accepted, declined or
-- cancelled. The invitee finds theirs once signed in with that email.
--
--   org_id  email            role    expires_at
--   7c1d…   omar@xhire.net   member  1762104800000
CREATE TABLE invitations (
	id TEXT PRIMARY KEY,
	org_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
	-- Trimmed and lower case; only the account with this email can accept it.
	email TEXT NOT NULL,
	-- The role it joins with: "admin" or "member".
	role TEXT NOT NULL,
	-- Who sent it; null once their account is deleted.
	invited_by TEXT REFERENCES users (id) ON DELETE SET NULL,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	UNIQUE (org_id, email)
) STRICT;

-- For the invitations waiting for a user's email, read on every recruiter page.
CREATE INDEX invitations_email ON invitations (email);

-- Early access is the company's now (organizations.early_access).
ALTER TABLE users DROP COLUMN early_access;
