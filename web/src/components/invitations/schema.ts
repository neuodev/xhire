import { MEMBER_ROLES } from "@xhire/db/schemas";
import { z } from "zod";

import { SignUpSchema } from "@/components/auth/schema";

/**
 * Inviting's and accepting's values and answers, shared by the components and their server actions
 * (server/invitations.ts, server/organizations.ts).
 */

/** An invitation as the dialog holds it: an email, checked as sign-up's, and its role. */
export const InviteSchema = z.strictObject({
	email: SignUpSchema.shape.email,
	role: z.enum(MEMBER_ROLES),
});

export type InviteForm = z.input<typeof InviteSchema>;

/**
 * What inviting came to: sent, or refused, as the email is a member's, too many wait, or too many
 * tries.
 */
export type InviteResult = "sent" | "already-member" | "full" | "limited";

/** What accepting came to: joined, or gone, as it expired or was cancelled meanwhile. */
export type AcceptResult = "joined" | "gone";
