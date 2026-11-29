import { MAX_USER_NAME_LENGTH } from "@xhire/db/schemas";
import { z } from "zod";

/** What can be wrong with a field, as the key of its message (onboarding.name.errors.*). */
export const NAME_ERRORS = ["firstRequired", "lastRequired", "tooLong"] as const;

/** One of the name's problems (NAME_ERRORS). */
export type NameError = (typeof NAME_ERRORS)[number];

/** A check's message: its problem's key, which the form translates: "tooLong" → { message: "tooLong" }. */
const error = (key: NameError) => ({ message: key });

/**
 * A recruiter's name, as onboarding asks for it before their company: both parts trimmed, each
 * up to MAX_USER_NAME_LENGTH characters.
 *   { firstName: " Galal ", lastName: "Mohamed" } → { firstName: "Galal", lastName: "Mohamed" }
 *   { firstName: "", … }                          → firstName "firstRequired"
 */
export const NameFormSchema = z.strictObject({
	/** Their first name, required. */
	firstName: z
		.string()
		.trim()
		.min(1, error("firstRequired"))
		.max(MAX_USER_NAME_LENGTH, error("tooLong")),
	/** Their last name, required. */
	lastName: z
		.string()
		.trim()
		.min(1, error("lastRequired"))
		.max(MAX_USER_NAME_LENGTH, error("tooLong")),
});

/** An empty form, nothing typed yet. */
export const NO_NAME: z.input<typeof NameFormSchema> = { firstName: "", lastName: "" };
