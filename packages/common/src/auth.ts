/**
 * Signing in, as every workspace names it: the database (email_codes), web that sends the codes,
 * and the emails that carry them.
 */
import { msOf } from "@/time";

/** How long an emailed code works once sent: 10 minutes, which its email states. */
export const CODE_LIFETIME_MS = msOf("10m");

/** What an emailed code proves: the email is theirs, a new browser is theirs, or a reset is. */
export const EMAIL_CODE_PURPOSES = ["verify-email", "login", "reset-password"] as const;

export type EmailCodePurpose = (typeof EMAIL_CODE_PURPOSES)[number];
