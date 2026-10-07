-- Each CV's content, as the SHA-256 of its file in lower-case hex, so a candidate cannot upload
-- the same file twice. Null only for CVs uploaded before this migration, which SQLite cannot
-- hash; every CV added since carries it.
ALTER TABLE cvs ADD COLUMN sha256 TEXT CHECK (
	sha256 IS NULL OR (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*')
);

-- One copy of a file per candidate. Nulls never collide, so older CVs are unaffected.
CREATE UNIQUE INDEX cvs_user_sha256 ON cvs (user_id, sha256);
