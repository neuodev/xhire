-- The wrong guesses at the codes we email, kept a day after the codes themselves are gone, so a
-- user's codes for one purpose take only so many wrong guesses a day between them, however many
-- are sent (models/codes.ts). Each guess is written here as it is counted, and deleted again when
-- it turns out right.
--
--   code_id  attempt  user_id  purpose       created_at
--   0b6f…    1        3f9a…    login         1761500000000
--   0b6f…    2        3f9a…    login         1761500004000
--   9c0d…    1        3f9a…    verify-email  1761500300000
CREATE TABLE email_code_failures (
	-- The code guessed at (email_codes), with no foreign key, as the code is deleted long before.
	code_id TEXT NOT NULL,
	-- Which guess on that code it was: 1 to 5.
	attempt INTEGER NOT NULL,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- The code's: "verify-email", "login" or "reset-password".
	purpose TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (code_id, attempt)
) STRICT;

-- For counting a user's failures for a purpose over the last day.
CREATE INDEX email_code_failures_user ON email_code_failures (user_id, purpose, created_at);

-- For deleting those over a day old at each send without scanning the table.
CREATE INDEX email_code_failures_age ON email_code_failures (created_at);
