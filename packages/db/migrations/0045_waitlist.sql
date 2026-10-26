-- The companies waiting for an invite, one row per email, from /join. The email is the key,
-- trimmed and lower case, so " Galal@Xhire.net" and "galal@xhire.net" are one entry and
-- joining again changes nothing. Their LinkedIn profile is kept as its username, as
-- candidates' are (0005_candidates.sql).
--
--   email              linkedin       created_at
--   galal@xhire.net    galalmohamed   1761500000000
--   ahmed@xhire.net    ahmedali       1761500360000
CREATE TABLE waitlist (
	-- At most 254 characters, the longest an address can be (RFC 5321).
	email TEXT PRIMARY KEY CHECK (
		email = lower(trim(email)) AND email LIKE '_%@_%' AND length(email) <= 254
	),
	-- The name in their profile's address, linkedin.com/in/<linkedin>: 3 to 100 characters, as
	-- LinkedIn allows, with no character of a link or an email (/ . : ? # @ or a space), so
	-- neither is ever kept as one.
	linkedin TEXT NOT NULL CHECK (
		length(linkedin) BETWEEN 3 AND 100 AND linkedin NOT GLOB '*[/.:?#@ ]*'
	),
	created_at INTEGER NOT NULL
) STRICT;
