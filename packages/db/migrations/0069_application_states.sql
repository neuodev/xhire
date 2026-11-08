-- Where the application stood in each stage it reached, for the recruiter's page of it: JSON,
-- { "analysis": "analyzed", "screening": "completed" }, written with stage and state
-- (Applications.saveProgress). A stage passed over or not reached has no key. Its rules live in zod
-- (SavedStatesSchema in schemas/progress.ts).
ALTER TABLE applications ADD COLUMN states TEXT NOT NULL DEFAULT '{}';

-- Each application so far stood only in its current stage, as far as D1 tells.
UPDATE applications SET states = json_object(stage, state);
