-- A session's device is now the user agent its browser signed in with, as it sent it, or NULL when
-- it sent none, so the settings page names the browser and system in its own language (web's
-- auth/device.ts) instead of D1 keeping English words ("Chrome on macOS"). SQLite cannot drop a
-- NOT NULL, so the column is dropped and added again: the sessions it held keep NULL, read as an
-- unknown device until they end. Neither statement rebuilds the table, and sessions has no CHECK
-- to move to zod.
--
--   device                                                               created_at
--   Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) … Chrome/131.0 …     1761500000000
--   NULL                                                                 1761400000000  (from before 0079)
ALTER TABLE sessions DROP COLUMN device;
ALTER TABLE sessions ADD COLUMN device TEXT;
