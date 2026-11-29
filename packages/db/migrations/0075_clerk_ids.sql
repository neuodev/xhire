-- Rows written under Clerk's ids (user_…, org_…), which no longer parse now that every user and
-- company id is a UUID (0072_auth.sql, 0073_organizations.sql).
--
-- Production's are our own team's: the vault, its log and tokens, and the playground's calls, kept
-- by moving them to new accounts for the same two people. Each account is staff, its email taken
-- as verified, with no password: its owner sets one through Forgot password, or signs in with
-- Google, which links to a verified email.
--
--   user_3KSW95o3SaurMGacYFuBuVdfREv → b22763ae-… (me@ahmedghait.com)
--   user_3Kyex7KL1ez35kkEPFN6mFg4rae → 24f62743-… (galalqassas0@gmail.com)
--
-- Each account is made only where its old id holds a row, so a database without them (local,
-- preview, a test's) gets neither.
INSERT INTO users (id, email, email_verified_at, type, created_at)
SELECT 'b22763ae-7864-46b1-849d-f33a465ab0d5', 'me@ahmedghait.com', unixepoch() * 1000, 'staff', unixepoch() * 1000
WHERE EXISTS (SELECT 1 FROM vault_entries WHERE created_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv')
	OR EXISTS (SELECT 1 FROM vault_tokens WHERE created_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv')
	OR EXISTS (SELECT 1 FROM vault_access WHERE user_id = 'user_3KSW95o3SaurMGacYFuBuVdfREv')
	OR EXISTS (SELECT 1 FROM playground_calls WHERE created_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv');

INSERT INTO users (id, email, email_verified_at, type, created_at)
SELECT '24f62743-3ed2-48fd-8b87-73f8142fceab', 'galalqassas0@gmail.com', unixepoch() * 1000, 'staff', unixepoch() * 1000
WHERE EXISTS (SELECT 1 FROM vault_tokens WHERE created_by = 'user_3Kyex7KL1ez35kkEPFN6mFg4rae')
	OR EXISTS (SELECT 1 FROM vault_access WHERE user_id = 'user_3Kyex7KL1ez35kkEPFN6mFg4rae');

-- Every column naming one of them, moved to their new ids.
UPDATE vault_entries SET created_by = 'b22763ae-7864-46b1-849d-f33a465ab0d5' WHERE created_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv';
UPDATE vault_entries SET updated_by = 'b22763ae-7864-46b1-849d-f33a465ab0d5' WHERE updated_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv';
UPDATE vault_workspaces SET created_by = 'b22763ae-7864-46b1-849d-f33a465ab0d5' WHERE created_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv';
UPDATE vault_tokens SET created_by = 'b22763ae-7864-46b1-849d-f33a465ab0d5' WHERE created_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv';
UPDATE vault_tokens SET created_by = '24f62743-3ed2-48fd-8b87-73f8142fceab' WHERE created_by = 'user_3Kyex7KL1ez35kkEPFN6mFg4rae';
UPDATE vault_tokens SET revoked_by = 'b22763ae-7864-46b1-849d-f33a465ab0d5' WHERE revoked_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv';
UPDATE vault_tokens SET revoked_by = '24f62743-3ed2-48fd-8b87-73f8142fceab' WHERE revoked_by = 'user_3Kyex7KL1ez35kkEPFN6mFg4rae';
UPDATE vault_access SET user_id = 'b22763ae-7864-46b1-849d-f33a465ab0d5' WHERE user_id = 'user_3KSW95o3SaurMGacYFuBuVdfREv';
UPDATE vault_access SET user_id = '24f62743-3ed2-48fd-8b87-73f8142fceab' WHERE user_id = 'user_3Kyex7KL1ez35kkEPFN6mFg4rae';
UPDATE playground_calls SET created_by = 'b22763ae-7864-46b1-849d-f33a465ab0d5' WHERE created_by = 'user_3KSW95o3SaurMGacYFuBuVdfREv';

-- Preview's are test companies' hiring: their jobs, assessments and questions, a candidate, and
-- what they spent. None of it is kept; production has none. Children go before what they
-- reference, so no foreign key is left pointing at a deleted row; deleting a job, candidate,
-- question or agent session takes what cascades from it (job_skills, cvs, question_templates,
-- agent_events…).
DELETE FROM applications
WHERE user_id LIKE 'user\_%' ESCAPE '\'
	OR job_id IN (SELECT id FROM jobs WHERE org_id LIKE 'org\_%' ESCAPE '\');
DELETE FROM candidates WHERE user_id LIKE 'user\_%' ESCAPE '\';
DELETE FROM transactions WHERE org_id LIKE 'org\_%' ESCAPE '\';
DELETE FROM model_usage WHERE org_id LIKE 'org\_%' ESCAPE '\';
DELETE FROM agent_sessions
WHERE org_id LIKE 'org\_%' ESCAPE '\' OR user_id LIKE 'user\_%' ESCAPE '\';
DELETE FROM jobs WHERE org_id LIKE 'org\_%' ESCAPE '\';
DELETE FROM questions WHERE org_id LIKE 'org\_%' ESCAPE '\';
DELETE FROM assessments WHERE org_id LIKE 'org\_%' ESCAPE '\';
DELETE FROM skills WHERE org_id LIKE 'org\_%' ESCAPE '\';
DELETE FROM locations WHERE org_id LIKE 'org\_%' ESCAPE '\';
