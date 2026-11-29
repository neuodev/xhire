import { MAX_USER_NAME_LENGTH } from "@xhire/db/schemas";
import { z } from "zod";

import { SignUpSchema } from "@/components/auth/schema";

/** The contact form's values and answer, shared by the form and its server action (server/contact.ts). */

/** What can be wrong with the name or the message, as the key of its message (contact.errors.*). */
export const CONTACT_ERRORS = ["nameRequired", "messageRequired", "tooLong"] as const;

/** One of them: "nameRequired". */
type ContactError = (typeof CONTACT_ERRORS)[number];

/**
 * A check's params naming its error by key, which the form turns into the page's language:
 *   error("tooLong") → { message: "tooLong" } → "2,000 characters at most."
 */
const error = (key: ContactError) => ({ message: key });

/** The longest message, in characters. */
export const MAX_MESSAGE_LENGTH = 2000;

/**
 * The form as typed. Validating trims it, and keeps the email as we store it:
 *   name     "  " is "nameRequired"; the input stops at 100 characters.
 *   email    as signing up's: "galal@xhire" is "email" (auth.errors.email).
 *   message  "  " is "messageRequired", over 2,000 characters "tooLong".
 *   website  a field people never see: filled, it was a bot (server/contact.ts).
 */
export const ContactSchema = z.strictObject({
	name: z.string().trim().min(1, error("nameRequired")).max(MAX_USER_NAME_LENGTH),
	email: SignUpSchema.shape.email,
	message: z
		.string()
		.trim()
		.min(1, error("messageRequired"))
		.max(MAX_MESSAGE_LENGTH, error("tooLong")),
	website: z.string(),
});

/** The form as typed, before validating trims it. */
export type ContactForm = z.input<typeof ContactSchema>;

/** An empty form, for someone signed out. */
export const NEW_CONTACT: ContactForm = { name: "", email: "", message: "", website: "" };

/** What sending came to: sent, or limited, as too many came from the email or the IP. */
export type ContactResult = "sent" | "limited";
