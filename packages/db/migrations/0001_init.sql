-- Schema v0. Conventions (types, timestamps, enums, IDs) are in packages/db/README.md.

-- Places a job can be based in, so the same place is one row we can aggregate on rather than
-- free text spelled ten ways. Our list of Egypt's governorates and their districts is seeded
-- (0002_egypt.sql) and shared by everyone; a place a recruiter types that the list lacks is
-- added as their organization's own. No country: we launch in Egypt only.
CREATE TABLE locations (
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL CHECK (kind IN ('governorate', 'district', 'custom')),
	-- The governorate a district lies in.
	parent_id TEXT REFERENCES locations (id),
	-- The organization that added a custom place; null for the seeded list.
	org_id TEXT,
	-- The place's name per language, as JSON: {"ar": "مدينة نصر", "en": "Nasr City"}. Seeded
	-- places have both; a custom one has the one it was typed in, the other null.
	name TEXT NOT NULL CHECK (
		json_valid(name)
		AND (name ->> '$.ar' IS NOT NULL OR name ->> '$.en' IS NOT NULL)
	),
	-- Other ways people spell it, per language, as JSON:
	-- {"ar": ["مدينه نصر"], "en": ["Madinet Nasr"]}.
	aliases TEXT NOT NULL DEFAULT '{"ar":[],"en":[]}' CHECK (json_valid(aliases)),
	-- Every name and alias, normalized by searchable() in @xhire/common.
	search TEXT NOT NULL,
	latitude REAL CHECK (latitude BETWEEN -90 AND 90),
	longitude REAL CHECK (longitude BETWEEN -180 AND 180),
	created_at INTEGER NOT NULL,
	CHECK ((kind = 'district') = (parent_id IS NOT NULL)),
	CHECK ((kind = 'custom') = (org_id IS NOT NULL)),
	CHECK ((latitude IS NULL) = (longitude IS NULL))
) STRICT;

-- An organization's custom place is one row however often it is typed.
CREATE UNIQUE INDEX locations_custom ON locations (org_id, search) WHERE kind = 'custom';

-- How a candidate is assessed. Its own table rather than columns on jobs, because an
-- assessment can be generated for one job, picked from a pre-built library and reused
-- across jobs, or hosted by an external platform.
CREATE TABLE assessments (
	id TEXT PRIMARY KEY,
	-- The organization that owns it; null for our pre-built library, shared by everyone.
	org_id TEXT,
	source TEXT NOT NULL CHECK (source IN ('generated', 'library', 'external')),
	title TEXT NOT NULL,
	-- What the assessment tests, in the recruiter's words.
	focus TEXT NOT NULL,
	-- Markdown shown to the candidate. Null for an external assessment, which carries its
	-- own, and for a generated one until it has been generated from the focus.
	instructions TEXT,
	-- Expected time to complete; null when untimed.
	duration_minutes INTEGER CHECK (duration_minutes > 0),
	-- The platform hosting an external assessment (e.g. `hackerrank`), and its ID there.
	provider TEXT,
	provider_assessment_id TEXT,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	CHECK (
		(source = 'external') = (provider IS NOT NULL AND provider_assessment_id IS NOT NULL)
	),
	CHECK ((source = 'library') = (org_id IS NULL))
) STRICT;

CREATE INDEX assessments_org ON assessments (org_id);

-- A job starts as a draft that our agent fills in with the recruiter, column by column, so
-- every content column is nullable until the job is published.
CREATE TABLE jobs (
	id TEXT PRIMARY KEY,
	org_id TEXT NOT NULL,
	-- The job's public link, xhire.net/<code>, which the recruiter shares with candidates.
	-- Seven random base62 characters, given when the job is created and kept for its whole
	-- life, so a shared link never changes; what it shows follows the job's status.
	code TEXT NOT NULL UNIQUE CHECK (length(code) = 7 AND code NOT GLOB '*[^0-9A-Za-z]*'),
	-- The recruiter who drafted the job.
	created_by TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
	-- The job's title, e.g. "Senior Backend Engineer".
	role TEXT,
	-- Markdown.
	description TEXT,
	seniority TEXT CHECK (seniority IN ('intern', 'junior', 'mid', 'senior', 'lead', 'principal')),
	employment_type TEXT CHECK (
		employment_type IN ('full-time', 'part-time', 'contract', 'internship')
	),
	workplace TEXT CHECK (workplace IN ('on-site', 'hybrid', 'remote')),
	-- Null for a remote job open anywhere.
	location_id TEXT REFERENCES locations (id),
	assessment_id TEXT REFERENCES assessments (id),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	published_at INTEGER,
	closed_at INTEGER,
	-- The last line of defence behind Jobs.publish: an open or closed job is complete.
	CHECK (
		status = 'draft'
		OR (
			role IS NOT NULL
			AND description IS NOT NULL
			AND seniority IS NOT NULL
			AND employment_type IS NOT NULL
			AND workplace IS NOT NULL
			AND (workplace = 'remote' OR location_id IS NOT NULL)
			AND published_at IS NOT NULL
		)
	),
	CHECK ((status = 'closed') = (closed_at IS NOT NULL))
) STRICT;

CREATE INDEX jobs_org ON jobs (org_id, created_at);

-- What a job asks of candidates, one skill at a time, so jobs and (later) candidates can be
-- matched on the same rows. Like locations: our catalogue is seeded (0003_skills.sql) and
-- shared by everyone; a skill a recruiter types that the catalogue lacks is added as their
-- organization's own.
CREATE TABLE skills (
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL CHECK (kind IN ('catalog', 'custom')),
	-- The organization that added a custom skill; null for the catalogue.
	org_id TEXT,
	-- The skill's name per language, as JSON. Technical skills keep their English name in
	-- Arabic too, so most catalogue skills have only {"ar": null, "en": "React"}.
	name TEXT NOT NULL CHECK (
		json_valid(name)
		AND (name ->> '$.ar' IS NOT NULL OR name ->> '$.en' IS NOT NULL)
	),
	-- Other ways people write it, per language, as JSON: {"ar": [], "en": ["ReactJS"]}.
	aliases TEXT NOT NULL DEFAULT '{"ar":[],"en":[]}' CHECK (json_valid(aliases)),
	-- Every name and alias, normalized by searchable() in @xhire/common.
	search TEXT NOT NULL,
	-- A public image of the tool's logo, shown beside the skill (e.g. from Simple Icons' CDN);
	-- null for a skill with no brand, such as "Distributed systems", which shows a generic icon.
	icon_url TEXT,
	created_at INTEGER NOT NULL,
	CHECK ((kind = 'custom') = (org_id IS NOT NULL))
) STRICT;

-- An organization's custom skill is one row however often it is typed.
CREATE UNIQUE INDEX skills_custom ON skills (org_id, search) WHERE kind = 'custom';

-- The skills a job asks for, in the order the recruiter listed them.
CREATE TABLE job_skills (
	job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
	skill_id TEXT NOT NULL REFERENCES skills (id),
	position INTEGER NOT NULL,
	PRIMARY KEY (job_id, skill_id)
) STRICT;
