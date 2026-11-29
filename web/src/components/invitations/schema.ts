/**
 * Inviting's and accepting's values and answers, shared by the components and their server actions
 * (server/invitations.ts, server/organizations.ts).
 */
import { MEMBER_ROLES } from "@xhire/db/schemas";
import { z } from "zod";

import { SignUpSchema } from "@/components/auth/schema";

/** An invitation as the dialog holds it: an email, checked as sign-up's, and its role. */
export const InviteSchema = z.strictObject({
	/** Who it is for, trimmed and lower case: " Omar@Xhire.net" → "omar@xhire.net". */
	email: SignUpSchema.shape.email,
	/** The role they join with. */
	role: z.enum(MEMBER_ROLES),
});

/** The dialog's form as typed, before InviteSchema trims the email. */
export type InviteForm = z.input<typeof InviteSchema>;

/**
 * What inviting came to: sent, or refused, as the email is a member's, too many wait, or too many
 * tries.
 */
export type InviteResult = "sent" | "already-member" | "full" | "limited";

/** What accepting came to: joined, or gone, as it expired or was cancelled meanwhile. */
export type AcceptResult = "joined" | "gone";
