-- A candidate's name and phone live in their Clerk account (first and last name, and a verified
-- primary phone number), next to their email and photo, so the user menu, Clerk's emails and our
-- pages all read the same values. The profile forms still ask for them, and save them to Clerk
-- (see web/src/auth/identity.ts). Existing values are dropped, not copied: only test candidates
-- exist, and the profile page asks again for what Clerk lacks.
ALTER TABLE candidates DROP COLUMN name;
ALTER TABLE candidates DROP COLUMN phone;
