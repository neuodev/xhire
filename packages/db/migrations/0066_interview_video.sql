-- An interview's final video: its key in the bucket, null until it is built. Its rules are in
-- InterviewSchema (schemas/interviews.ts), as 0057_interview_lifecycle.sql left the table no CHECK.
--
--   video  applications/0b6f…/interviews/screening/calls/final.mp4
ALTER TABLE interviews ADD COLUMN video TEXT;
