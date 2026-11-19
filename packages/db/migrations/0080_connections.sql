-- The apps a user let act as them through our MCP server (/mcp): Claude, ChatGPT, any MCP client.
-- Each Allow on the consent page is one row, keeping only the SHA-256 of its access token (good
-- for an hour) and of its refresh token (good for 30 days unused, replaced at each refresh).
-- Deleting the row disconnects the app: both tokens stop working at once.
--
--   id     user_id  client_id                              refresh_expires_at
--   9b1e…  3f9a…    https://chatgpt.com/oauth/client.json  1764100000000
CREATE TABLE connections (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- The app: the address of its Client ID Metadata Document.
	client_id TEXT NOT NULL,
	access_hash TEXT NOT NULL UNIQUE,
	access_expires_at INTEGER NOT NULL,
	refresh_hash TEXT NOT NULL UNIQUE,
	-- When the refresh token stops working, and the connection with it.
	refresh_expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- For deleting the expired ones at each new connection without scanning the table.
CREATE INDEX connections_expiry ON connections (refresh_expires_at);

-- OAuth's authorization codes: the one-time code the consent page gives an app once the user
-- allows it, kept as a SHA-256 until the app exchanges it for tokens, or for a minute. Each holds
-- what that exchange is checked against: the app, where it sent the user back, and its PKCE
-- challenge.
--
--   user_id  client_id                              redirect_uri                            code_challenge
--   3f9a…    https://chatgpt.com/oauth/client.json  https://chatgpt.com/connector_platform…  E9Mel…
CREATE TABLE authorization_codes (
	hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	client_id TEXT NOT NULL,
	-- The address the user was sent back to with the code.
	redirect_uri TEXT NOT NULL,
	-- The SHA-256 of the app's PKCE code verifier, in base64url (S256).
	code_challenge TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- For deleting the expired ones at each new code without scanning the table.
CREATE INDEX authorization_codes_expiry ON authorization_codes (expires_at);
