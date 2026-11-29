-- The apps a user let act as them through our MCP server (/mcp): Claude, ChatGPT, any MCP client.
-- Each Allow on the consent page is one row, keeping only the SHA-256 of its access token (good
-- for an hour) and of its refresh token (good for 30 days unused, replaced at each refresh), and of
-- the refresh token it replaced, so that one coming back, stolen, ends the row (RFC 9700 §4.14.2).
-- Deleting the row disconnects the app: both tokens stop working at once.
--
--   id     user_id  client_id                              client_name  refresh_expires_at
--   9b1e…  3f9a…    https://chatgpt.com/oauth/client.json  ChatGPT      1764100000000
CREATE TABLE connections (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- The app: the address of its Client ID Metadata Document.
	client_id TEXT NOT NULL,
	-- "ChatGPT", as the document names it on the consent page, or its host when it names none.
	client_name TEXT NOT NULL,
	access_hash TEXT NOT NULL UNIQUE,
	access_expires_at INTEGER NOT NULL,
	refresh_hash TEXT NOT NULL UNIQUE,
	-- The refresh token the last refresh replaced; null until the first.
	previous_refresh_hash TEXT UNIQUE,
	-- When the refresh token stops working, and the connection with it: 30 days after it was issued,
	-- so when the app last connected or refreshed.
	refresh_expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- For deleting the expired ones at each new connection without scanning the table.
CREATE INDEX connections_expiry ON connections (refresh_expires_at);

-- For listing a user's apps in their settings.
CREATE INDEX connections_user ON connections (user_id);

-- OAuth's authorization codes: the one-time code the consent page gives an app once the user
-- allows it, kept as a SHA-256 for a minute, used or not, so a code exchanged twice is caught and
-- the connection its first exchange made ends (RFC 6749 §4.1.2). Each holds what that exchange is
-- checked against (the app, where it sent the user back, and its PKCE challenge) and the app's
-- name, which the connection it makes keeps.
--
--   user_id  client_id                              client_name  redirect_uri                            code_challenge
--   3f9a…    https://chatgpt.com/oauth/client.json  ChatGPT      https://chatgpt.com/connector_platform…  E9Mel…
CREATE TABLE authorization_codes (
	hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	client_id TEXT NOT NULL,
	client_name TEXT NOT NULL,
	-- The address the user was sent back to with the code.
	redirect_uri TEXT NOT NULL,
	-- The SHA-256 of the app's PKCE code verifier, in base64url (S256).
	code_challenge TEXT NOT NULL,
	-- When an exchange used it, right or wrong; null until one does.
	used_at INTEGER,
	-- The connection (connections) that exchange made, or would have, had it been right; null until
	-- it is used. No foreign key: a wrong exchange names one never made, and one made may end first.
	connection_id TEXT,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- For deleting the expired ones at each new code without scanning the table.
CREATE INDEX authorization_codes_expiry ON authorization_codes (expires_at);
