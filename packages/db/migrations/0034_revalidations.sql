-- When each of Next's cache tags was last revalidated: OpenNext's D1 tag cache (web's
-- NEXT_TAG_CACHE_D1 binding) writes a row when a server action calls revalidateTag or updateTag,
-- and every cached read checks it, so the blog's pages read a post again once it is published.
-- Its shape is OpenNext's, camelCase columns included, as its code queries them; `opennextjs-
-- cloudflare deploy` creates it IF NOT EXISTS too, so it is declared here to keep this folder
-- the whole schema.
--
--   tag                  revalidatedAt   stale           expire
--   "<build id>/blog"    1767225600000   1767225600000   null
CREATE TABLE IF NOT EXISTS revalidations (
	tag TEXT NOT NULL,
	revalidatedAt INTEGER NOT NULL,
	stale INTEGER,
	expire INTEGER DEFAULT NULL,
	UNIQUE (tag) ON CONFLICT REPLACE
) STRICT;
