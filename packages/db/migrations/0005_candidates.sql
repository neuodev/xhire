-- A candidate's profile: filled in once at onboarding, right after they sign up, and reused for
-- every job they apply to. One row per Clerk user.
CREATE TABLE candidates (
	user_id TEXT PRIMARY KEY,
	-- As they write it, in Arabic or English.
	name TEXT NOT NULL CHECK (length(trim(name)) > 0),
	-- E.164: a plus, the country code, then the number, digits only (+201001234567).
	phone TEXT NOT NULL CHECK (
		phone GLOB '+[1-9]*' AND substr(phone, 2) NOT GLOB '*[^0-9]*'
		AND length(phone) BETWEEN 9 AND 16
	),
	-- Where they live: a place on our list of Egypt's places, never an organization's own.
	location_id TEXT NOT NULL REFERENCES locations (id),
	-- Their GitHub and LinkedIn usernames, without the URL: github.com/<github>,
	-- linkedin.com/in/<linkedin>.
	github TEXT,
	linkedin TEXT,
	-- Their portfolio (Behance, Dribbble, a site), as an https URL.
	portfolio TEXT CHECK (portfolio LIKE 'https://%'),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
) STRICT;

-- A candidate's CVs, PDFs only. They keep several (one tailored per kind of role, say) and pick
-- one for each job they apply to; onboarding uploads the first. The file is in the CVS bucket.
CREATE TABLE cvs (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES candidates (user_id) ON DELETE CASCADE,
	-- The object's key in the CVS bucket.
	key TEXT NOT NULL UNIQUE,
	-- The file's name as they uploaded it, and its size in bytes.
	name TEXT NOT NULL CHECK (length(name) > 0),
	size INTEGER NOT NULL CHECK (size > 0),
	created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX cvs_user ON cvs (user_id, created_at);
