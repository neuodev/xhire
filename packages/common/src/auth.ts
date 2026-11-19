/**
 * Signing in, as every workspace names it: the database (email_codes, connections), web that sends
 * the codes and issues MCP clients their tokens, and the emails that carry the codes.
 */
import { msOf } from "@/time";

/** How many digits an emailed code has: "048213". */
export const CODE_DIGITS = 6;

/** How long an emailed code works once sent: 10 minutes, which its email states. */
export const CODE_LIFETIME_MS = msOf("10m");

/** The wait before another code for the same user and purpose: 60 seconds, as the page counts it. */
export const CODE_RESEND_AFTER_MS = msOf("60s");

/** What an emailed code proves: the email is theirs, a new browser is theirs, or a reset is. */
export const EMAIL_CODE_PURPOSES = ["verify-email", "login", "reset-password"] as const;

export type EmailCodePurpose = (typeof EMAIL_CODE_PURPOSES)[number];

/** How long an invitation to a company works: 7 days, which its email states. */
export const INVITATION_LIFETIME_MS = msOf("7d");

/**
 * How long an MCP client's access token works: an hour, which the token endpoint states as
 * `expires_in`. The app refreshes it before then, unasked.
 */
export const ACCESS_TOKEN_LIFETIME_MS = msOf("1h");
