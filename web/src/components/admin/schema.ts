import { z } from "zod";

/**
 * Free credit one of our admins gives a company, as the grant form asks for it: whole pounds,
 * and why, which the ledger keeps beside who gave it (see Transactions.grant).
 */

/** What can be wrong with a field, as the key of its message (admin.grant.errors.*). */
export const GRANT_ERRORS = ["required", "tooLarge", "tooLong"] as const;

export type GrantError = (typeof GRANT_ERRORS)[number];

const error = (key: GrantError) => ({ message: key });

/**
 * The most one grant gives, in pounds: well past any real grant, so a slip of the keyboard
 * (500000 for 5000) is caught rather than granted.
 */
export const MAX_GRANT_EGP = 100_000;

/** The longest reason a grant keeps, in characters. */
export const MAX_NOTE_LENGTH = 500;

/**
 * The form's values as typed, checked as they are granted:
 *   amount  the digits of whole pounds, as the amount field gives them: "5000" is 5,000 EGP;
 *           empty or "0" is "required", over MAX_GRANT_EGP "tooLarge".
 *   note    " Pilot " is "Pilot"; empty is "required", over MAX_NOTE_LENGTH "tooLong".
 */
export const GrantFormSchema = z.strictObject({
	amount: z
		.string()
		.regex(/^[1-9]\d*$/u, error("required"))
		.refine((digits) => Number(digits) <= MAX_GRANT_EGP, error("tooLarge")),
	note: z.string().trim().min(1, error("required")).max(MAX_NOTE_LENGTH, error("tooLong")),
});

export type GrantForm = z.infer<typeof GrantFormSchema>;

export const NEW_GRANT: GrantForm = { amount: "", note: "" };
