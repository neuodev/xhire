-- The code each time the candidate paused typing in the technical interview, kept since 0050: nothing
-- ever read it, and the evaluation judges the solutions the interviewer saved and the call, not how the
-- candidate typed (docs/interview/technical/evaluation.md). The code itself stays in interview_code,
-- saved as they type.
DROP INDEX interview_snapshots_interview;
DROP TABLE interview_snapshots;
