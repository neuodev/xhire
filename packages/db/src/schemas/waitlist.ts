import { z } from "zod";

import { LINKEDIN_USERNAME } from "@/schemas/candidates";

/** The longest an email address can be, in characters (RFC 5321). */
export const EMAIL_MAX_LENGTH = 254;

/**
 * A company waiting for an invite (migrations/0045_waitlist.sql). The email is trimmed and
 * lower-cased as it is parsed: " Galal@Xhire.net" is "galal@xhire.net".
 */
export const WaitlistEntrySchema = z.strictObject({
	email: z.string().trim().toLowerCase().pipe(z.email().max(EMAIL_MAX_LENGTH)),
	/** Their LinkedIn profile's username, linkedin.com/in/<linkedin>: "galalmohamed". */
	linkedin: z.string().regex(LINKEDIN_USERNAME),
	createdAt: z.number().int(),
});

export type WaitlistEntry = z.infer<typeof WaitlistEntrySchema>;
