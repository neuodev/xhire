-- The grant a reset code gives the session it starts: until when that session may set a new
-- password without the old one, once (models/sessions.ts). Null for every other session, and once
-- it is used. Adding a nullable column rebuilds nothing, and sessions has no CHECK to move to zod.
--
--   device            created_at     reset_expires_at
--   Chrome on macOS   1761500000000  1761500600000   (a reset code's, 10 minutes to use it)
--   Safari on iOS     1761400000000                  (a sign-in's)
ALTER TABLE sessions ADD COLUMN reset_expires_at INTEGER;
