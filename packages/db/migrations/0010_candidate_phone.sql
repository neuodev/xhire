-- A candidate's phone comes back here from Clerk (see 0009_candidate_identity.sql). Clerk keeps
-- a phone only as a way to sign in or a second factor, verified by SMS, and its SMS refuses
-- Egyptian numbers, which most of our candidates have. Their name stays in Clerk.
--
-- E.164: a plus, the country code, then the number, digits only (+201001234567). Null only for
-- candidates whose phone 0009 dropped, until they next save it; the profile forms ask for it.
ALTER TABLE candidates ADD COLUMN phone TEXT CHECK (
	phone IS NULL OR (
		phone GLOB '+[1-9]*' AND substr(phone, 2) NOT GLOB '*[^0-9]*'
		AND length(phone) BETWEEN 9 AND 16
	)
);
