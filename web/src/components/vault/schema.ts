import { MAX_NAME_LENGTH, MAX_NOTE_LENGTH, MAX_VALUE_LENGTH, VAULT_KINDS } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The vault's forms, as an admin fills them in, checked in the browser as they are sent and
 * again by the server actions (server/vault.ts). An empty note is no note; an empty value, when
 * changing an entry, keeps the one it has.
 */

/** What can be wrong with a field, as the key of its message (vault.errors.*). */
export const VAULT_ERRORS = ["required", "nameFormat", "oneLine", "tooLong"] as const;

export type VaultError = (typeof VAULT_ERRORS)[number];

const error = (key: VaultError) => ({ message: key });

/**
 * An entry's name, as an env file names it:
 *   "ANTHROPIC_API_KEY" → valid;  "anthropic_key", "2FA", "APP-URL" → "nameFormat"
 */
const NameField = z
	.string()
	.trim()
	.min(1, error("required"))
	.max(MAX_NAME_LENGTH, error("tooLong"))
	.regex(/^[A-Z][A-Z0-9_]*$/u, error("nameFormat"));

/** A value on one line, as an env file holds it; a pasted one keeps its spaces. */
const ValueField = z
	.string()
	.max(MAX_VALUE_LENGTH, error("tooLong"))
	.regex(/^[^\r\n]*$/u, error("oneLine"));

const NoteField = z.string().trim().max(MAX_NOTE_LENGTH, error("tooLong"));

/** A new entry: its name, kind and value, and what it is for (optional). */
export const EntryFormSchema = z.strictObject({
	name: NameField,
	kind: z.enum(VAULT_KINDS),
	value: ValueField.min(1, error("required")),
	note: NoteField,
});

export type EntryForm = z.infer<typeof EntryFormSchema>;

export const NEW_ENTRY: EntryForm = { name: "", kind: "secret", value: "", note: "" };

/** A change to an entry: a new value (empty keeps the one it has), and its note. */
export const ChangeFormSchema = z.strictObject({
	value: ValueField,
	note: NoteField,
});

export type ChangeForm = z.infer<typeof ChangeFormSchema>;

/** A new token: whose or what it is. */
export const TokenFormSchema = z.strictObject({
	name: z.string().trim().min(1, error("required")).max(MAX_NOTE_LENGTH, error("tooLong")),
});

export type TokenForm = z.infer<typeof TokenFormSchema>;

export const NEW_TOKEN: TokenForm = { name: "" };
