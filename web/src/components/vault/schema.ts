import {
	MAX_NAME_LENGTH,
	MAX_NOTE_LENGTH,
	MAX_VALUE_LENGTH,
	MAX_WORKSPACE_LENGTH,
	VAULT_ENVS,
	VAULT_KINDS,
	type VaultEnv,
} from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The vault's forms, as an admin fills them in, checked in the browser as they are sent and
 * again by the server actions (server/vault.ts). An empty note is no note; an empty value, when
 * changing a secret, keeps the one it has; no workspaces is every workspace.
 */

/** What can be wrong with a field, as the key of its message (vault.errors.*). */
export const VAULT_ERRORS = ["required", "nameFormat", "workspaceFormat", "tooLong"] as const;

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

/**
 * A value as its field holds it, line breaks and all (a PEM key, a JWKS); a pasted one keeps its
 * spaces. It is sent with its breaks escaped (escapeBreaks), so it fits the vault's one line, and
 * its length is counted as sent: each break is two characters there.
 *   "a\nb" → 4 characters ("a\\nb")
 */
const ValueField = z
	.string()
	.refine((value) => escapeBreaks(value).length <= MAX_VALUE_LENGTH, error("tooLong"));

/**
 * A value as the vault keeps it, on one line as an env file holds it: each line break typed in its
 * field written as \n, the way a PEM key goes in an env file.
 *   "-----BEGIN KEY-----⏎MIIB…⏎-----END KEY-----"
 *     → "-----BEGIN KEY-----\nMIIB…\n-----END KEY-----"
 *   "a\r\nb" (a Windows break) → "a\nb", one escaped break
 *   "https://xhire.net"         → "https://xhire.net", as it is
 */
export function escapeBreaks(value: string): string {
	return value.replace(/\r\n|\r|\n/gu, "\\n");
}

/**
 * A value as its field shows it: each \n the vault keeps written as the line break it stands for,
 * so a multi-line value opens on its lines. escapeBreaks() undoes it, so a value saved again
 * unchanged is saved as it was.
 *   "-----BEGIN KEY-----\nMIIB…" → "-----BEGIN KEY-----⏎MIIB…"
 */
export function unescapeBreaks(value: string): string {
	return value.replaceAll("\\n", "\n");
}

const NoteField = z.string().trim().max(MAX_NOTE_LENGTH, error("tooLong"));

/** The workspaces an entry is for, picked from the declared ones; none is every workspace. */
const WorkspacesField = z.array(z.string());

/**
 * A new entry: its name, kind and value, the workspaces it is for, and what it is for (optional).
 * The value may be empty: `REDIS_PASSWORD=` is a setting too.
 */
export const EntryFormSchema = z.strictObject({
	name: NameField,
	kind: z.enum(VAULT_KINDS),
	value: ValueField,
	workspaces: WorkspacesField,
	note: NoteField,
});

export type EntryForm = z.infer<typeof EntryFormSchema>;

export const NEW_ENTRY: EntryForm = {
	name: "",
	kind: "secret",
	value: "",
	workspaces: [],
	note: "",
};

/**
 * A change to an entry, as its form holds it: its name, the value field's text, its workspaces,
 * its note.
 */
export const ChangeFormSchema = z.strictObject({
	name: NameField,
	value: ValueField,
	workspaces: WorkspacesField,
	note: NoteField,
});

export type ChangeForm = z.infer<typeof ChangeFormSchema>;

/**
 * A change as the form sends it: its name (the one it has, or a new one), the new value, or null
 * to keep the saved one (a secret's empty field, as its value is never shown to start from), its
 * workspaces, and the note.
 */
export const ChangeSchema = z.strictObject({
	name: NameField,
	value: ValueField.nullable(),
	workspaces: WorkspacesField,
	note: NoteField,
});

export type Change = z.infer<typeof ChangeSchema>;

/** A new token, the vault's or the blog's (components/posts/token.tsx): whose or what it is. */
export const TokenFormSchema = z.strictObject({
	name: z.string().trim().min(1, error("required")).max(MAX_NOTE_LENGTH, error("tooLong")),
});

export type TokenForm = z.infer<typeof TokenFormSchema>;

export const NEW_TOKEN: TokenForm = { name: "" };

/**
 * A new vault token: its name, and the environments it pulls, at least one. The form holds its
 * send until one is picked, so `required` here only meets a request made by hand.
 */
export const VaultTokenFormSchema = TokenFormSchema.extend({
	envs: z.array(z.enum(VAULT_ENVS)).min(1, error("required")),
});

export type VaultTokenForm = z.infer<typeof VaultTokenFormSchema>;

/**
 * A new vault token's form as it opens: no name yet, pulling the environment the link names, or
 * none picked yet.
 *   newVaultToken("local") → { name: "", envs: ["local"] };  newVaultToken(null) → { …, envs: [] }
 */
export function newVaultToken(env: VaultEnv | null): VaultTokenForm {
	if (env === null) return { ...NEW_TOKEN, envs: [] };
	return { ...NEW_TOKEN, envs: [env] };
}

/**
 * A new workspace: its name, lower kebab-case from a letter.
 *   "web", "job-board" → valid;  "Web", "job_board" → "workspaceFormat"
 */
export const WorkspaceFormSchema = z.strictObject({
	name: z
		.string()
		.trim()
		.min(1, error("required"))
		.max(MAX_WORKSPACE_LENGTH, error("tooLong"))
		.regex(/^[a-z][a-z0-9-]*$/u, error("workspaceFormat")),
});

export type WorkspaceForm = z.infer<typeof WorkspaceFormSchema>;

export const NEW_WORKSPACE: WorkspaceForm = { name: "" };
