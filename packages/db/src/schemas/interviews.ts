import { INTERVIEW_END_REASONS, INTERVIEW_KINDS } from "@xhire/common";
import { z } from "zod";

/**
 * The interviews a candidate is invited to (the interviews table): one of each kind per
 * application, from the invitation to its end.
 */

/**
 * Where an interview stands: invited (the candidate may join until it expires), completed
 * (the agent ended the call), expired (it was never ended in time).
 */
export const INTERVIEW_STATUSES = ["invited", "completed", "expired"] as const;

export const InterviewSchema = z.strictObject({
	id: z.uuid(),
	applicationId: z.uuid(),
	kind: z.enum(INTERVIEW_KINDS),
	status: z.enum(INTERVIEW_STATUSES),
	/** The key, in the bucket, of its plan: interviews/<application id>/<id>/plan.json. */
	plan: z.string().min(1),
	invitedAt: z.number().int(),
	/** The last moment the candidate may join, in ms since the epoch. */
	expiresAt: z.number().int(),
	/** When the candidate first joined; null until then. */
	startedAt: z.number().int().nullable(),
	/** When it was completed or expired; null while invited. */
	endedAt: z.number().int().nullable(),
	/** Why the agent ended it; null unless completed. */
	endReason: z.enum(INTERVIEW_END_REASONS).nullable(),
});

export type Interview = z.infer<typeof InterviewSchema>;

/** An invitation, as the engine makes one. */
export type NewInterview = Pick<
	Interview,
	"id" | "applicationId" | "kind" | "plan" | "invitedAt" | "expiresAt"
>;
