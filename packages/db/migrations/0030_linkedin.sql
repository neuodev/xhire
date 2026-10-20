-- What screening read of a candidate's LinkedIn for an application, through HarvestAPI's Apify
-- actors (see schemas/linkedin.ts): the profile, its positions, schools, skills and
-- recommendations, and the posts and comments of the last year. Each row keeps the columns we
-- read, and in `raw` its object exactly as the actor returned it, every field we do not read
-- included, so more can be read later without scraping again.
--
-- Screening the application again replaces it all: the profile's row is deleted, which takes
-- every other row with it, and written anew. Each list keeps the actor's order in `position`,
-- 0 first.
CREATE TABLE linkedin_profiles (
	application_id TEXT PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
	-- The name in its address: linkedin.com/in/<username>.
	username TEXT NOT NULL CHECK (length(username) > 0),
	headline TEXT,
	about TEXT,
	-- The photo's URL.
	photo TEXT,
	-- When the account was created, in ms since the epoch.
	registered_at INTEGER,
	-- When the actors ran, in ms since the epoch.
	fetched_at INTEGER NOT NULL,
	-- The profile actor's item, its lists included.
	raw TEXT NOT NULL CHECK (json_valid(raw))
) STRICT;

-- A position in the experience section; end_month is null while it is current.
CREATE TABLE linkedin_positions (
	application_id TEXT NOT NULL REFERENCES linkedin_profiles (application_id) ON DELETE CASCADE,
	position INTEGER NOT NULL CHECK (position >= 0),
	title TEXT,
	company TEXT,
	-- Null when the profile states none, or a label we do not know (a localised one).
	employment_type TEXT CHECK (
		employment_type IN (
			'full-time', 'part-time', 'self-employed', 'freelance',
			'contract', 'internship', 'apprenticeship', 'seasonal'
		)
	),
	description TEXT,
	-- Months as "2024-04".
	start_month TEXT CHECK (start_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	end_month TEXT CHECK (end_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	raw TEXT NOT NULL CHECK (json_valid(raw)),
	PRIMARY KEY (application_id, position)
) STRICT;

CREATE TABLE linkedin_schools (
	application_id TEXT NOT NULL REFERENCES linkedin_profiles (application_id) ON DELETE CASCADE,
	position INTEGER NOT NULL CHECK (position >= 0),
	name TEXT,
	degree TEXT,
	start_month TEXT CHECK (start_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	end_month TEXT CHECK (end_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	raw TEXT NOT NULL CHECK (json_valid(raw)),
	PRIMARY KEY (application_id, position)
) STRICT;

CREATE TABLE linkedin_skills (
	application_id TEXT NOT NULL REFERENCES linkedin_profiles (application_id) ON DELETE CASCADE,
	position INTEGER NOT NULL CHECK (position >= 0),
	name TEXT NOT NULL CHECK (length(name) > 0),
	raw TEXT NOT NULL CHECK (json_valid(raw)),
	PRIMARY KEY (application_id, position)
) STRICT;

-- Every recommendation the candidate received, those with no text too.
CREATE TABLE linkedin_recommendations (
	application_id TEXT NOT NULL REFERENCES linkedin_profiles (application_id) ON DELETE CASCADE,
	position INTEGER NOT NULL CHECK (position >= 0),
	writer TEXT,
	-- The writer's headline, such as "Engineering Manager at Paymob".
	headline TEXT,
	text TEXT,
	raw TEXT NOT NULL CHECK (json_valid(raw)),
	PRIMARY KEY (application_id, position)
) STRICT;

-- Their own posts, and the ones they shared with their commentary, from the last year; empty
-- text when a post has none.
CREATE TABLE linkedin_posts (
	application_id TEXT NOT NULL REFERENCES linkedin_profiles (application_id) ON DELETE CASCADE,
	position INTEGER NOT NULL CHECK (position >= 0),
	text TEXT NOT NULL,
	-- In ms since the epoch.
	posted_at INTEGER NOT NULL,
	raw TEXT NOT NULL CHECK (json_valid(raw)),
	PRIMARY KEY (application_id, position)
) STRICT;

-- Their comments on others' posts from the last year, with the post's text when there is one.
CREATE TABLE linkedin_comments (
	application_id TEXT NOT NULL REFERENCES linkedin_profiles (application_id) ON DELETE CASCADE,
	position INTEGER NOT NULL CHECK (position >= 0),
	text TEXT NOT NULL,
	posted_at INTEGER NOT NULL,
	post TEXT,
	raw TEXT NOT NULL CHECK (json_valid(raw)),
	PRIMARY KEY (application_id, position)
) STRICT;
