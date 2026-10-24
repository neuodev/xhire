-- Our blog (xhire.net/blog), written by our admins in /admin/blog. A post is MDX, in Arabic,
-- English, or both, under one slug. Each language has its working copy (post_drafts), which the
-- editor saves as it is typed; publishing snapshots every language's copy into a revision
-- (post_revisions, post_revision_texts), and the post points at the one the public reads. So
-- editing a published post changes nothing public until it is published again, and every
-- version published stays, to restore into the drafts.
--
--   posts           slug           revision_id  publish_at
--                   hiring-in-egypt   9b1e…        1767225600000   (public from Jan 1st, 2026)
--                   hiring-faster     null         null            (never published)
--   post_drafts     post_id  locale  title
--                   3f9a…    ar      "التوظيف في مصر"
--                   3f9a…    en      "Hiring in Egypt"
CREATE TABLE posts (
	id TEXT PRIMARY KEY,
	-- Its address, xhire.net/blog/<slug>: lower-case letters and digits, in words joined by
	-- hyphens, the same in every language.
	slug TEXT NOT NULL UNIQUE CHECK (
		length(slug) BETWEEN 1 AND 100
		AND slug NOT GLOB '*[^a-z0-9-]*'
		AND slug NOT GLOB '-*'
		AND slug NOT GLOB '*-'
		AND slug NOT GLOB '*--*'
	),
	-- The revision the public reads; null while the post is unpublished.
	revision_id TEXT REFERENCES post_revisions (id),
	-- When it is public from, in ms since the epoch: the date it shows. Later than now while it
	-- is scheduled. Kept as it is when the post is published again with changes.
	publish_at INTEGER,
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	-- Who last changed it (a draft, its slug, publishing), and when.
	updated_by TEXT NOT NULL,
	updated_at INTEGER NOT NULL,
	CHECK ((revision_id IS NULL) = (publish_at IS NULL))
) STRICT;

-- The public list, newest first.
CREATE INDEX posts_by_publish_at ON posts (publish_at DESC) WHERE revision_id IS NOT NULL;

-- A language's working copy: the post is written in each language it has a row for. Its fields
-- may be empty while it is drafted; publishing needs a title, a preview image and a body in
-- every one.
CREATE TABLE post_drafts (
	post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	locale TEXT NOT NULL CHECK (locale IN ('ar', 'en')),
	title TEXT NOT NULL,
	-- One or two sentences under the title, in the list and in a shared link's preview.
	description TEXT NOT NULL,
	-- JSON array of the post's topics, e.g. ["Hiring", "Egypt"].
	tags TEXT NOT NULL CHECK (json_valid(tags) AND json_type(tags) = 'array'),
	-- Its preview image, on its card, atop the post and in a shared link's preview: its key in
	-- the public xhire-assets bucket, e.g. "blog/3f9a…/8c2e….png". Null until one is uploaded.
	image TEXT CHECK (length(image) > 0),
	-- The post itself, as MDX.
	body TEXT NOT NULL,
	updated_by TEXT NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (post_id, locale)
) STRICT;

-- A version of the post as it was published, by whom and when. Never changed once written.
CREATE TABLE post_revisions (
	id TEXT PRIMARY KEY,
	post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX post_revisions_by_post ON post_revisions (post_id, created_at DESC);

-- A revision's copy of each language's draft, as post_drafts held it.
CREATE TABLE post_revision_texts (
	revision_id TEXT NOT NULL REFERENCES post_revisions (id) ON DELETE CASCADE,
	locale TEXT NOT NULL CHECK (locale IN ('ar', 'en')),
	title TEXT NOT NULL CHECK (length(trim(title)) > 0),
	description TEXT NOT NULL,
	tags TEXT NOT NULL CHECK (json_valid(tags) AND json_type(tags) = 'array'),
	image TEXT NOT NULL CHECK (length(image) > 0),
	body TEXT NOT NULL CHECK (length(trim(body)) > 0),
	PRIMARY KEY (revision_id, locale)
) STRICT;
