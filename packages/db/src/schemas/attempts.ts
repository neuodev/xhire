import { z } from "zod";

/**
 * A public GitHub repository's address, as an attempt keeps it, its owner and name captured:
 *   "https://github.com/galal/rate-limiter" → valid
 *   "https://github.com/galal", "https://github.com/galal/x.git", "github.com/galal/x" → invalid
 */
export const GITHUB_REPOSITORY =
	/^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)(?<!\.git)$/;

/** The largest repository a candidate can submit, in MB. */
export const MAX_REPOSITORY_MB = 200;

/**
 * A candidate's attempt at their job's assessment (the attempts table), one per application,
 * from the invitation to the submission. Times are in ms since the epoch.
 */
export const AttemptSchema = z.strictObject({
	applicationId: z.uuid(),
	/** When the engine invited them. */
	invitedAt: z.int(),
	/** When they first opened it; null until then. */
	readAt: z.int().nullable(),
	/** When their repository was accepted; null until then. */
	submittedAt: z.int().nullable(),
	/** The public GitHub repository they submitted: https://github.com/galal/rate-limiter. */
	repository: z.string().regex(GITHUB_REPOSITORY).nullable(),
	/** When the reminders gave up on them; null while they are not dormant. */
	dormantAt: z.int().nullable(),
});

export type Attempt = z.infer<typeof AttemptSchema>;

/**
 * What the candidate reads of their job's assessment: its title, its instructions (Markdown) and
 * the time it asks for, in minutes; never its checks. Instructions and time are null while unset.
 */
export const AssignedAssessmentSchema = z.strictObject({
	title: z.string(),
	instructions: z.string().nullable(),
	durationMinutes: z.int().nullable(),
});

export type AssignedAssessment = z.infer<typeof AssignedAssessmentSchema>;
