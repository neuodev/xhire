-- The codes we emailed in the last hour, kept after each code is replaced, so a user is sent only
-- so many codes for one purpose an hour, whoever asks for them (models/codes.ts): no one can flood
-- an inbox, or keep replacing someone's reset code every minute.
--
--   code_id  user_id  purpose         created_at
--   0b6f…    3f9a…    reset-password  1761500000000
--   9c0d…    3f9a…    reset-password  1761500065000
CREATE TABLE email_code_sends (
	-- The code sent (email_codes), with no foreign key, as the code is replaced long before; a
	-- code whose email failed to send is deleted here with it.
	code_id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- The code's: "verify-email", "login" or "reset-password".
	purpose TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- For counting a user's codes for a purpose over the last hour.
CREATE INDEX email_code_sends_user ON email_code_sends (user_id, purpose, created_at);

-- For deleting those over an hour old at each send without scanning the table.
CREATE INDEX email_code_sends_age ON email_code_sends (created_at);
