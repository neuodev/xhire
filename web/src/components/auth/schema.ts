import { CODE_DIGITS } from "@xhire/common";
import { buildEmailSchema, SignUpTypeSchema } from "@xhire/db/schemas";
import { z } from "zod";

import type { CodeSend } from "@/auth/codes";

/** Signing up's values and answers, shared by its form and its server actions (auth/signup.ts). */

/** What can be wrong with a field, as the key of its message (auth.signUp.errors.*). */
export const SIGN_UP_ERRORS = ["email", "short", "long"] as const;

type SignUpError = (typeof SIGN_UP_ERRORS)[number];

const error = (key: SignUpError) => ({ message: key });

/** A password's length, in characters: NIST's advice, with no rules about what it holds. */
const PASSWORD_LENGTH = { min: 8, max: 128 } as const;

/**
 * The account as the form holds it. Validating keeps the email as we store it:
 *   email     " Galal@Xhire.net" is "galal@xhire.net"; "galal@xhire" is "email".
 *   password  under 8 characters is "short", over 128 "long"; spaces count.
 */
export const SignUpSchema = z.strictObject({
	type: SignUpTypeSchema,
	email: buildEmailSchema(error("email")),
	password: z
		.string()
		.min(PASSWORD_LENGTH.min, error("short"))
		.max(PASSWORD_LENGTH.max, error("long")),
});

export type SignUpForm = z.input<typeof SignUpSchema>;

/**
 * What asking for the code came to: sent, the email taken, or limited. Never waiting (CodeSend):
 * signing up again deletes the pending code (models/users.ts), so a new one is sent at once.
 */
export type SignUpResult = CodeSend | "taken" | "limited";

/** A code as typed, all six digits: "048213". */
export const CodeSchema = z.string().regex(new RegExp(`^\\d{${CODE_DIGITS}}$`));

/** What confirming the email came to: accepted, with the page to go on to, or wrong or expired. */
export type ConfirmResult = { status: "accepted"; next: string } | { status: "wrong" | "expired" };
