-- Screening reports what it found, and no longer scores: each row holds Clef's answers about a
-- source and what our code measured on it (see schemas/screenings.ts), so the score goes.
ALTER TABLE screenings DROP COLUMN score;
