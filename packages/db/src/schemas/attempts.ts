import { z } from "zod";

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
	repository: z.url().nullable(),
	/** When the reminders gave up on them; null while they are not dormant. */
	dormantAt: z.int().nullable(),
});

export type Attempt = z.infer<typeof AttemptSchema>;
