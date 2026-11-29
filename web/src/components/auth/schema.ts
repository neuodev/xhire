import { CODE_DIGITS, type EmailCodePurpose } from "@xhire/common";
import { buildEmailSchema, SignUpTypeSchema } from "@xhire/db/schemas";
import { z } from "zod";

import type { CodeConfirm, CodeSend } from "@/auth/codes";

/**
 * Signing up's, signing in's and resetting's values and answers, shared by their forms and their
 * server actions (auth/signup.ts, auth/signin.ts, auth/reset.ts).
 */

/** What can be wrong with a field, as the key of its message (auth.errors.*). */
export const FIELD_ERRORS = ["email", "short", "long", "required"] as const;

/** One of FIELD_ERRORS. */
type FieldError = (typeof FIELD_ERRORS)[number];

/** A check's error, its key as its message, for the form to read back: "short" → { message: "short" }. */
const error = (key: FieldError) => ({ message: key });

/** A password's length, in characters: NIST's advice, with no rules about what it holds. */
const PASSWORD_LENGTH = { min: 8, max: 128 } as const;

/**
 * The account as the form holds it. Validating keeps the email as we store it:
 *   email     " Galal@Xhire.net" is "galal@xhire.net"; "galal@xhire" is "email".
 *   password  under 8 characters is "short", over 128 "long"; spaces count.
 */
export const SignUpSchema = z.strictObject({
	/** The account picked: a candidate's or a recruiter's. */
	type: SignUpTypeSchema,
	/** The email, as we keep it. */
	email: buildEmailSchema(error("email")),
	/** The password, 8 to 128 characters. */
	password: z
		.string()
		.min(PASSWORD_LENGTH.min, error("short"))
		.max(PASSWORD_LENGTH.max, error("long")),
});

/** The sign-up as typed, before SignUpSchema reads it. */
export type SignUpForm = z.input<typeof SignUpSchema>;

/**
 * What asking for the code came to: sent; waiting, as signing up again within a minute of the
 * last code spends it but keeps its wait (models/users.ts); capped, the hour's codes sent; the
 * email taken; or limited.
 */
export type SignUpResult = CodeSend | "taken" | "limited";

/**
 * The sign-in as the form holds it. The password's length goes unchecked, as it was checked when
 * the account was made:
 *   email     as signing up's;  password  "" is "required"
 */
export const SignInSchema = z.strictObject({
	/** The email, as signing up's. */
	email: SignUpSchema.shape.email,
	/** The password, of any length but none. */
	password: z.string().min(1, error("required")),
});

/** The sign-in as typed, before SignInSchema reads it. */
export type SignInForm = z.input<typeof SignInSchema>;

/**
 * What signing in came to: signed in, with the page to go on to; a code sent, or one sent under a
 * minute ago (waiting), to verify an email never verified or to confirm a new browser; or wrong,
 * limited, or capped, the hour's codes sent. A wrong email and a wrong password are the same answer.
 */
export type SignInResult =
	| {
			status: "signed-in";
			/** The page to go on to. */
			next: string;
	  }
	| {
			status: "code";
			/** What the code is for: verifying the email, or confirming a new browser. */
			purpose: SignInCodePurpose;
			/** Whether it was sent now, or one sent under a minute ago stands (waiting). */
			sent: Exclude<CodeSend, "capped">;
	  }
	| { status: "wrong" | "limited" | "capped" };

/** What a code signing in sends is for. */
export type SignInCodePurpose = Exclude<EmailCodePurpose, "reset-password">;

/**
 * What signing in with Google came to when it signed no one in, as sign-in's and sign-up's
 * ?google= (auth/google.ts): sign-up's other type has the email, said under sign-up's title; the
 * trip expired, Google has not verified the email, Google or we failed, or too many tries, each
 * its toast.
 */
const GoogleNoticeSchema = z.enum(["taken", "expired", "unverified", "failed", "limited"]);

/** One of GoogleNoticeSchema's notices. */
export type GoogleNotice = z.infer<typeof GoogleNoticeSchema>;

/**
 * A page's ?google=; null for none, or anything but a notice:
 *   "failed" → "failed";  "nope" → null;  undefined → null
 */
export function readGoogleNotice(value: unknown): GoogleNotice | null {
	const notice = GoogleNoticeSchema.safeParse(value);
	return notice.success ? notice.data : null;
}

/** The account's type, as asked after Google (auth/signup.ts, signUpWithGoogle). */
export const GoogleSignupSchema = z.strictObject({
	/** The account picked: a candidate's or a recruiter's. */
	type: SignUpTypeSchema,
});

/**
 * What making the account asked after Google came to, and the page to go on to: created, then
 * onboarding; or expired, past 10 minutes, then sign-in saying so.
 */
export type GoogleSignupResult = {
	/** Whether the account was made, or the question expired. */
	status: "created" | "expired";
	/** The page to go on to. */
	next: string;
};

/** A code as typed, all six digits: "048213". */
export const CodeSchema = z.string().regex(new RegExp(`^\\d{${CODE_DIGITS}}$`));

/** What confirming a code is sent: the code, and the page they came from (auth/back.ts). */
export const ConfirmSchema = z.strictObject({
	/** The code as typed. */
	code: CodeSchema,
	/** The page they came from; null for none. */
	back: z.string().nullable(),
});

/**
 * What confirming a code came to: accepted, with the page to go on to; or wrong, expired, or
 * locked, as the day's wrong guesses at codes for it are taken (CodeCheck); or limited, as too
 * many guesses came this minute (auth/codes.ts).
 */
export type ConfirmResult =
	| {
			status: "accepted";
			/** The page to go on to. */
			next: string;
	  }
	| { status: Exclude<CodeConfirm["status"], "accepted"> };

/** A confirm action, as a page hands it down (auth/signup.ts, auth/signin.ts, auth/reset.ts). */
export type ConfirmAction = (input: z.input<typeof ConfirmSchema>) => Promise<ConfirmResult>;

/** The email a reset code goes to, as signing up's. */
export const ResetEmailSchema = SignInSchema.pick({ email: true });

/** The reset's email as typed. */
export type ResetEmailForm = z.input<typeof ResetEmailSchema>;

/**
 * What asking for a reset code came to: sent, whether or not the email has an account; waiting or
 * capped, for an account (CodeSend); or limited.
 */
export type ResetResult = CodeSend | "limited";

/** The new password, as signing up's. */
export const NewPasswordSchema = SignUpSchema.pick({ password: true });

/** The new password as typed. */
export type NewPasswordForm = z.input<typeof NewPasswordSchema>;

/**
 * What saving the new password came to: saved, or expired, as the session's reset grant is past
 * its 10 minutes, used, or was never given; either way, the page to go on to.
 */
export type NewPasswordResult = {
	/** Whether the password was saved, or the grant had expired. */
	status: "saved" | "expired";
	/** The page to go on to. */
	next: string;
};
