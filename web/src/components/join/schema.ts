import { EMAIL_MAX_LENGTH, LINKEDIN_USERNAME, normalizeLinkedinUsername } from "@xhire/db/schemas";
import { z } from "zod";

/** What can be wrong with a field, as the key of its message (join.errors.<field>.*). */
export const JOIN_ERRORS = ["required", "invalid"] as const;

type JoinError = (typeof JOIN_ERRORS)[number];

const error = (key: JoinError) => ({ message: key });

/**
 * The waitlist's form, as /join asks for it. Validating normalizes it as it is stored:
 *   email     trimmed: "  " is "required", and "galal@" or one over 254 characters is
 *             "invalid". The waitlist lower-cases it as it stores it.
 *   linkedin  the username, from the name or the profile's link:
 *             "linkedin.com/in/galalmohamed/" is "galalmohamed", empty is "required", and
 *             "linkedin.com/company/xhire" is "invalid".
 */
export const JoinSchema = z.strictObject({
	email: z
		.string()
		.trim()
		.min(1, error("required"))
		.pipe(z.email(error("invalid")).max(EMAIL_MAX_LENGTH, error("invalid"))),
	linkedin: z
		.string()
		.transform(normalizeLinkedinUsername)
		.pipe(z.string().min(1, error("required")).regex(LINKEDIN_USERNAME, error("invalid"))),
});

/** The form as typed, before validating normalizes it. */
export const NEW_JOIN: z.input<typeof JoinSchema> = { email: "", linkedin: "" };
