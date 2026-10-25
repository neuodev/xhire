-- An assessment takes whole hours, from 1 to 20: a time with part of an hour rounds up, and a
-- longer one is cut to 20 hours. SQLite divides integers whole:
--   270 → (270 + 59) / 60 × 60 = 300 (5 h);  240 stays 240;  2790 → 1200 (20 h)

UPDATE assessments
SET duration_minutes = MIN(1200, (duration_minutes + 59) / 60 * 60)
WHERE duration_minutes IS NOT NULL;
