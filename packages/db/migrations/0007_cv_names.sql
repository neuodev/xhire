-- A copy is the same file under the same name. The same file under a new name is a new CV: a
-- candidate may upload it again just to give it a better name (cv-final.pdf, then
-- sara-ali-backend.pdf). sha256 stays the hash of the content alone, so the same document is
-- still recognized whatever its name.
DROP INDEX cvs_user_sha256;

CREATE UNIQUE INDEX cvs_user_file ON cvs (user_id, sha256, name);
