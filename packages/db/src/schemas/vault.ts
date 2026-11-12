import {
	UserIdSchema,
	VaultAccessIdSchema,
	VaultEntryIdSchema,
	VaultTokenIdSchema,
} from "@xhire/common";
import { z } from "zod";

/**
 * Our vault (migrations/0027_vault.sql, 0028_vault_workspaces.sql, 0037_vault_token_envs.sql,
 * 0068_vault_reveal.sql): the settings each environment runs with, the tokens that pull them (each
 * from one environment or several), and the log of every access to either.
 */

/** The environments the vault keeps settings for. */
export const VAULT_ENVS = ["production", "staging", "local"] as const;

export type VaultEnv = (typeof VAULT_ENVS)[number];

/** The longest a workspace's name is, in characters. */
export const MAX_WORKSPACE_LENGTH = 64;

/**
 * A workspace's name, as our admins declare it: lower kebab-case, from a letter. A setting is for
 * some workspaces within its environment, or for every one; one for a workspace takes the place
 * of the one for every workspace there. ./start.sh gives each env file its folder's workspace
 * (engine/.env, "engine").
 *   "web", "engine", "job-board" → valid;  "Web", "2fa", "job_board" → invalid
 */
export const VaultWorkspaceNameSchema = z
	.string()
	.max(MAX_WORKSPACE_LENGTH)
	.regex(/^[a-z][a-z0-9-]*$/);

/** A workspace our admins declared, and who did when. */
export const VaultWorkspaceSchema = z.strictObject({
	name: VaultWorkspaceNameSchema,
	createdBy: UserIdSchema,
	createdAt: z.number().int(),
});

export type VaultWorkspace = z.infer<typeof VaultWorkspaceSchema>;

/** A secret is never shown once saved; a variable's value is. */
export const VAULT_KINDS = ["secret", "variable"] as const;

export type VaultKind = (typeof VAULT_KINDS)[number];

/**
 * What an access did:
 *   view          an admin listed an environment's entries (variables' values, secrets' names)
 *   reveal        an admin read one secret's value on /admin/vault
 *   pull          a token read one entry's value, as ./start.sh and a release do
 *   create        an admin added an entry
 *   update        an admin changed an entry's name, value, note or workspaces; a new name is
 *                 written over the entry's past rows too, so its history reads under the name it
 *                 has now
 *   generate      an admin had a fresh random value made for an entry (no longer offered; kept for
 *                 the rows that record it)
 *   delete        an admin removed an entry
 *   create-token      an admin made a token
 *   revoke-token      an admin revoked a token
 *   create-workspace  an admin declared a workspace
 *   delete-workspace  an admin removed one
 *   deny              a pull was refused: its token is unknown, revoked, or does not pull the
 *                     environment asked for
 */
export const VAULT_ACTIONS = [
	"view",
	"reveal",
	"pull",
	"create",
	"update",
	"generate",
	"delete",
	"create-token",
	"revoke-token",
	"create-workspace",
	"delete-workspace",
	"deny",
] as const;

export type VaultAction = (typeof VAULT_ACTIONS)[number];

/** The longest name an entry takes, in characters. */
export const MAX_NAME_LENGTH = 128;

/** The longest value an entry takes, in characters: room for a long key or a JWT. */
export const MAX_VALUE_LENGTH = 32_768;

/** The longest note an entry, or name a token, takes, in characters. */
export const MAX_NOTE_LENGTH = 500;

/** The longest an origin's field is kept, in characters; a longer user agent is cut. */
export const MAX_ORIGIN_LENGTH = 512;

/**
 * An entry's name, as an env file names it: upper case letters, digits and underscores, from a
 * letter.
 *   "ANTHROPIC_API_KEY", "R2_BUCKET"  → valid
 *   "anthropic_key", "2FA_SECRET", "APP-URL"  → invalid
 */
export const VaultNameSchema = z
	.string()
	.max(MAX_NAME_LENGTH)
	.regex(/^[A-Z][A-Z0-9_]*$/);

/**
 * An entry's value: one line, as an env file holds it, so it has no line breaks; empty is a value
 * too (`REDIS_PASSWORD=` for a local Redis with none). A multi-line value (a PEM key) is saved
 * with its breaks escaped, as \n.
 */
export const VaultValueSchema = z
	.string()
	.max(MAX_VALUE_LENGTH)
	.regex(/^[^\r\n]*$/);

/** What an entry is for, or a token's whose it is: trimmed, never empty. */
const NoteSchema = z.string().trim().min(1).max(MAX_NOTE_LENGTH);

/**
 * The workspaces an entry is for, each once, by name; none for every workspace.
 *   ["engine", "web"] → for engine and web;  [] → for every workspace
 */
export const VaultEntryWorkspacesSchema = z
	.array(VaultWorkspaceNameSchema)
	.refine((names) => new Set(names).size === names.length, "Each workspace once")
	.transform((names) => [...names].sort());

/** An entry as the admin pages see it: a secret's value is never read out of the vault for them. */
export const VaultEntrySchema = z.strictObject({
	id: VaultEntryIdSchema,
	env: z.enum(VAULT_ENVS),
	name: VaultNameSchema,
	workspaces: VaultEntryWorkspacesSchema,
	kind: z.enum(VAULT_KINDS),
	/** A variable's value; null for a secret. */
	value: VaultValueSchema.nullable(),
	/**
	 * A secret's last characters, to tell it apart without showing it ("a1b2" of "sk-…a1b2"); null
	 * for a variable, and for a secret too short to give any of it away (models/vault.ts).
	 */
	hint: z.string().min(1).nullable(),
	note: NoteSchema.nullable(),
	createdBy: UserIdSchema,
	createdAt: z.number().int(),
	updatedBy: UserIdSchema,
	updatedAt: z.number().int(),
});

export type VaultEntry = z.infer<typeof VaultEntrySchema>;

/** A new entry, as an admin adds it: for the workspaces given, or, with none, for every one. */
export const NewVaultEntrySchema = z.strictObject({
	env: z.enum(VAULT_ENVS),
	name: VaultNameSchema,
	workspaces: VaultEntryWorkspacesSchema,
	kind: z.enum(VAULT_KINDS),
	value: VaultValueSchema,
	note: NoteSchema.nullable(),
});

export type NewVaultEntry = z.input<typeof NewVaultEntrySchema>;

/**
 * A change to an entry, by its id: a new name, a new value, a new note (null to clear it), new
 * workspaces, or any of them; what is left out is kept. Its kind stays: a secret turned variable
 * would show its value.
 *   { id, name: "DO_TOKEN" }                  → renamed, all else kept
 *   { id, value: "sk-new", note: null }       → new value, note cleared
 *   { id }                                    → invalid: it changes nothing
 */
export const VaultChangeSchema = z
	.strictObject({
		id: VaultEntryIdSchema,
		name: VaultNameSchema.optional(),
		value: VaultValueSchema.optional(),
		note: NoteSchema.nullable().optional(),
		workspaces: VaultEntryWorkspacesSchema.optional(),
	})
	.refine(
		(change) =>
			change.name !== undefined ||
			change.value !== undefined ||
			change.note !== undefined ||
			change.workspaces !== undefined,
		{ message: "A change sets a name, a value, a note, workspaces, or some of them" },
	);

export type VaultChange = z.input<typeof VaultChangeSchema>;

/**
 * The environments a token pulls: at least one, each once, in VAULT_ENVS' order.
 *   ["local", "production"] → ["production", "local"];  [], ["local", "local"] → invalid
 */
export const VaultTokenEnvsSchema = z
	.array(z.enum(VAULT_ENVS))
	.min(1)
	.refine((envs) => new Set(envs).size === envs.length, "Each environment once")
	.transform((envs) => VAULT_ENVS.filter((env) => envs.includes(env)));

/** A token, as the admin pages list it: never the token itself, which only its maker saw. */
export const VaultTokenSchema = z.strictObject({
	id: VaultTokenIdSchema,
	name: NoteSchema,
	envs: VaultTokenEnvsSchema,
	/** The token's start, e.g. "xv_3fA9kQ2z", to tell it apart. */
	hint: z.string().min(1),
	createdBy: UserIdSchema,
	createdAt: z.number().int(),
	lastUsedAt: z.number().int().nullable(),
	revokedBy: UserIdSchema.nullable(),
	revokedAt: z.number().int().nullable(),
});

export type VaultToken = z.infer<typeof VaultTokenSchema>;

/** A new token, as an admin names it, and the environments it pulls. */
export const NewVaultTokenSchema = z.strictObject({
	name: NoteSchema,
	envs: VaultTokenEnvsSchema,
});

export type NewVaultToken = z.input<typeof NewVaultTokenSchema>;

/** One of an origin's fields: null when the request did not carry it; a long one is cut. */
const OriginFieldSchema = z
	.string()
	.min(1)
	.transform((value) => value.slice(0, MAX_ORIGIN_LENGTH))
	.nullable();

/**
 * Where a request came from, as Cloudflare saw it:
 *   { ip: "197.34.1.20", country: "EG", userAgent: "curl/8.7.1", ray: "8f1c2a3b4d5e6f70-CAI" }
 */
export const VaultOriginSchema = z.strictObject({
	ip: OriginFieldSchema,
	country: OriginFieldSchema,
	userAgent: OriginFieldSchema,
	ray: OriginFieldSchema,
});

export type VaultOrigin = z.input<typeof VaultOriginSchema>;

/**
 * One access, as the log lists it. An admin (userId) did all but pulls and denials, which a
 * token did. tokenId is the token that pulled, the revoked one a denial refused (null for an
 * unknown one), or the one an admin made or revoked.
 */
export const VaultAccessSchema = z.strictObject({
	id: VaultAccessIdSchema,
	action: z.enum(VAULT_ACTIONS),
	userId: UserIdSchema.nullable(),
	tokenId: VaultTokenIdSchema.nullable(),
	env: z.enum(VAULT_ENVS).nullable(),
	name: z.string().nullable(),
	/** The workspace a pull asked for, or our admins added or removed; null otherwise. */
	workspace: z.string().nullable(),
	ip: z.string().nullable(),
	country: z.string().nullable(),
	userAgent: z.string().nullable(),
	ray: z.string().nullable(),
	createdAt: z.number().int(),
});

export type VaultAccess = z.infer<typeof VaultAccessSchema>;

/** The actions a token does; an admin does every other one. */
const TOKEN_ACTIONS: readonly VaultAction[] = ["pull", "deny"];

/** The actions that name the token they did or were done to. */
const ACTIONS_WITH_TOKEN: readonly VaultAction[] = ["pull", "create-token", "revoke-token"];

/** The actions that name the workspace they were done to. */
const ACTIONS_WITH_WORKSPACE: readonly VaultAction[] = ["create-workspace", "delete-workspace"];

/**
 * An access as it is written to the log: what VaultAccessSchema reads, held to the rules the table
 * kept as CHECKs before 0068_vault_reveal.sql moved them here.
 *   a pull or a denial is a token's, so names no admin; every other action is an admin's
 *     { action: "reveal", userId: "user_2Z…" } → valid;  { action: "pull", userId: "user_2Z…" } → invalid
 *   a pull, a token made or a token revoked names its token
 *     { action: "create-token", tokenId: null } → invalid
 *   a workspace added or removed names it
 *     { action: "delete-workspace", workspace: null } → invalid
 */
export const VaultAccessRowSchema = VaultAccessSchema.refine(
	(row) => TOKEN_ACTIONS.includes(row.action) === (row.userId === null),
	{ message: "A pull or a denial is a token's; every other action an admin's" },
)
	.refine((row) => !ACTIONS_WITH_TOKEN.includes(row.action) || row.tokenId !== null, {
		message: "A pull, or a token made or revoked, names its token",
	})
	.refine((row) => !ACTIONS_WITH_WORKSPACE.includes(row.action) || row.workspace !== null, {
		message: "A workspace added or removed is named",
	});

/**
 * What a token's pull gives: the environment it pulled, the workspace it asked for (null for
 * none), and the values of the names it asked for there, by name, each the entry's for that
 * workspace, else the one for every workspace, with each one's kind, so a deploy knows which to
 * send as a secret.
 *   { env: "local", workspace: "agents", values: { LIVEKIT_URL: "ws://livekit:7880" },
 *     kinds: { LIVEKIT_URL: "variable" } }
 */
export const VaultPullSchema = z.strictObject({
	env: z.enum(VAULT_ENVS),
	workspace: VaultWorkspaceNameSchema.nullable(),
	values: z.record(VaultNameSchema, VaultValueSchema),
	kinds: z.record(VaultNameSchema, z.enum(VAULT_KINDS)),
});

export type VaultPull = z.infer<typeof VaultPullSchema>;

/** The most names one pull asks for: every env file of ours together declares far fewer. */
export const MAX_PULL_NAMES = 500;

/**
 * The names a pull asks for: at least one, each a valid name, at most MAX_PULL_NAMES.
 *   ["APP_URL", "CLERK_SECRET_KEY"] → valid;  [], ["app-url"] → invalid
 */
export const VaultPullNamesSchema = z.array(VaultNameSchema).min(1).max(MAX_PULL_NAMES);

/** Which accesses the log shows: one environment's, one action's, or every one (null). */
export const VaultFilterSchema = z.strictObject({
	env: z.enum(VAULT_ENVS).nullable(),
	action: z.enum(VAULT_ACTIONS).nullable(),
});

export type VaultFilter = z.infer<typeof VaultFilterSchema>;
