import {
	AuthSessionIdSchema,
	type EmailCodeId,
	OAuthClientIdSchema,
	type OrgId,
	OrgIdSchema,
	orNull,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import { z } from "zod";

import { flagColumn } from "@/columns";

/** Who a user is to us: one who applies, one who hires, or our own team, who run /admin. */
export const USER_TYPES = ["candidate", "recruiter", "staff"] as const;

/** One of USER_TYPES: "candidate", "recruiter" or "staff". */
export type UserType = (typeof USER_TYPES)[number];

/** The types anyone can sign up as; staff are set by hand in D1. */
export const SignUpTypeSchema = z.enum(USER_TYPES).exclude(["staff"]);

/** A type sign-up offers: "candidate" or "recruiter". */
export type SignUpType = z.infer<typeof SignUpTypeSchema>;

/** What anyone can sign in with besides a password, each linked in its own column: google_id. */
export const OAUTH_PROVIDERS = ["google"] as const;

/** One of OAUTH_PROVIDERS: "google". */
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

/** The longest first or last name, in characters. */
export const MAX_USER_NAME_LENGTH = 100;

/**
 * A first or last name as every write keeps it: trimmed, 1 to MAX_USER_NAME_LENGTH characters;
 * null for none. Reads parse through UserSchema instead, which holds whatever was kept before.
 *   " Galal " → "Galal";  null → null;  "" or 101 characters → refused
 */
export const UserNameSchema = z.string().trim().min(1).max(MAX_USER_NAME_LENGTH).nullable();

/** A user's name as a write keeps it, both parts or one (UserNameSchema). */
export const UserNameWriteSchema = z
	.strictObject({ firstName: UserNameSchema, lastName: UserNameSchema })
	.partial();

/** What a member may do in their company: an admin also runs its team; a member hires. */
export const MEMBER_ROLES = ["admin", "member"] as const;

/** One of MEMBER_ROLES: "admin" or "member". */
export type MemberRole = (typeof MEMBER_ROLES)[number];

/**
 * An email as we keep it, trimmed and lower case: " Galal@Xhire.net" → "galal@xhire.net". A form
 * passes the message its error shows.
 */
export function buildEmailSchema(params?: { message: string }) {
	return z.string().trim().toLowerCase().pipe(z.email(params));
}

/** An email as we keep it (buildEmailSchema). */
export const EmailSchema = buildEmailSchema();

/**
 * Who a provider signed in from sign-in with an email that has no account yet, kept while they
 * pick its type (models/oauth.ts): their id there, their email, name and photo's address, and the
 * page they came from.
 */
export const OAuthSignupSchema = z.strictObject({
	/** The provider that signed them in: "google". */
	provider: z.enum(OAUTH_PROVIDERS),
	/** Their id at the provider, Google's `sub`: "1047…". */
	providerId: z.string(),
	/** The email the provider verified: "galal@xhire.net". */
	email: EmailSchema,
	/** The first name they share there; null for none. */
	firstName: z.string().nullable(),
	/** The last name they share there; null for none, as Google sends for some. */
	lastName: z.string().nullable(),
	/** Their photo's address at the provider, copied into our bucket once the account is made. */
	photo: z.string().nullable(),
	/** The page they came from, to go on to after onboarding (auth/back.ts); null for none. */
	back: z.string().nullable(),
});

/** Who a provider signed in, waiting for the type (OAuthSignupSchema). */
export type OAuthSignup = z.infer<typeof OAuthSignupSchema>;

/**
 * What asking for an emailed code came to: started, its code shown only now; waiting, as the
 * user's last code for the purpose is under a minute old, with that code's id, so the browser that
 * asked can take the code already in the inbox; or capped, as the user was sent the hour's codes
 * for the purpose.
 */
export type CodeStart =
	| { status: "started"; id: EmailCodeId; code: string }
	| { status: "waiting"; id: EmailCodeId }
	| { status: "capped" };

/**
 * What checking an emailed code came to: accepted, for the user it was sent to; wrong, with
 * guesses left; expired: unknown, used, past its time, or out of guesses, so a new one is needed;
 * or locked: the user's codes for its purpose took their day's wrong guesses, so no code of theirs
 * for it takes a guess until the oldest is a day old. The fifth wrong guess is expired, not wrong.
 */
export type CodeCheck =
	| { status: "accepted"; userId: UserId }
	| { status: "wrong" | "expired" | "locked" };

/** A user, as read: who they are, not how they sign in. */
export const UserSchema = z.strictObject({
	/** Their id. */
	id: UserIdSchema,
	/** The email they sign in with, one account per email: "galal@xhire.net". */
	email: EmailSchema,
	/** Their first name; null while they have given none. */
	firstName: z.string().nullable(),
	/** Their last name; null while they have given none. */
	lastName: z.string().nullable(),
	/**
	 * Their photo's key in the private bucket, a JPG or PNG (PHOTO_TYPE_BY_EXTENSION), which web
	 * serves at the same path (app/photos): "photos/3f9a…/8c2e….jpg"; null for none.
	 */
	photo: z.string().nullable(),
	/** Who they are to us (USER_TYPES). */
	type: z.enum(USER_TYPES),
});

/** A user, as read (UserSchema). */
export type User = z.infer<typeof UserSchema>;

/** A user's name, null while they have given none: sign-up does not ask for it. */
export type UserName = Pick<User, "firstName" | "lastName">;

/**
 * A user's name as a page shows it, their first and last joined; null with neither:
 *   { firstName: "Galal", lastName: "Qassas" } → "Galal Qassas"
 *   { firstName: "Galal", lastName: null }     → "Galal"
 *   { firstName: null, lastName: null }        → null
 */
export function fullName(name: UserName): string | null {
	const parts = [name.firstName, name.lastName].filter((part) => part !== null);
	return orNull(parts.join(" "));
}

/** A signed-in browser, as read: everything but its token's hash, which never leaves the database. */
export const SessionSchema = z.strictObject({
	/** Its id. */
	id: AuthSessionIdSchema,
	/** Who is signed in on it. */
	userId: UserIdSchema,
	/** The organization they work in; null for a candidate, or a recruiter with none yet. */
	orgId: OrgIdSchema.nullable(),
	/**
	 * The user agent the browser signed in with, as it sent it, which the page reads its browser
	 * and system from (web's auth/device.ts): "Mozilla/5.0 (Macintosh; …) Chrome/131.0 …"; null when
	 * it sent none, or for a session from before 0079_session_agents.sql.
	 */
	device: z.string().nullable(),
	/** When it signed in, in ms since the epoch. */
	createdAt: z.number().int(),
	/** When it was last used, to the day: it is noted at most once a day. */
	lastSeenAt: z.number().int(),
	/** When it stops working, in ms since the epoch, pushed on as it is used (models/sessions.ts). */
	expiresAt: z.number().int(),
	/**
	 * Until when it may set a new password without the old one, once: 10 minutes from the reset
	 * code that started it (Sessions.resetPassword); null for any other session, and once used.
	 */
	resetExpiresAt: z.number().int().nullable(),
});

/** A signed-in browser, as read (SessionSchema). */
export type Session = z.infer<typeof SessionSchema>;

/**
 * What a user allowed on the consent page, kept with the authorization code the app exchanges for
 * its tokens (models/connections.ts): the app and its name, where to send the user back, and its
 * PKCE code challenge. Each field is OAuth's parameter of the same name: client_id, client_name…
 */
export const ConsentSchema = z.strictObject({
	userId: UserIdSchema,
	clientId: OAuthClientIdSchema,
	/** "ChatGPT", or its metadata document's host when the document names none. */
	clientName: z.string().min(1),
	/** "https://claude.ai/api/mcp/auth_callback", "http://localhost:3118/callback". */
	redirectUri: z.url(),
	/**
	 * As S256 makes it: the SHA-256 of the app's code verifier in base64url, 32 bytes → 43
	 * characters (cipher.ts, codeChallengeOf):
	 *   "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM" → valid;  "E9Mel"; "plain-verifier" → invalid
	 */
	codeChallenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
});

export type Consent = z.infer<typeof ConsentSchema>;

/** Who an access token acts as, for a call to /mcp: the user, and the app holding it. */
export const ConnectionSchema = z.strictObject({
	userId: UserIdSchema,
	clientId: OAuthClientIdSchema,
});

export type Connection = z.infer<typeof ConnectionSchema>;

/**
 * An app the user connected, as their settings list it: one per app, however many times they
 * allowed it, with when it was last used.
 */
export const ConnectedAppSchema = z.strictObject({
	clientId: OAuthClientIdSchema,
	clientName: z.string(),
	/** When it last connected or refreshed its tokens, in milliseconds. */
	usedAt: z.number(),
});

export type ConnectedApp = z.infer<typeof ConnectedAppSchema>;

/** The tokens an app gets for a connection, shown only once: "xa_Lr7W…" and "xr_3fA9…". */
export type ConnectionTokens = { access: string; refresh: string };

/** The signed-in user's place in their session's company. */
export type SignedInMember = {
	/** The company. */
	orgId: OrgId;
	/** Their role there. */
	role: MemberRole;
	/** Whether the company was let in from the waitlist. */
	earlyAccess: boolean;
};

/**
 * Who is signed in on a browser, as read on each request: their session, their user (what the
 * guards ask, and what their sidebar's account shows), and their place in the session's company,
 * from the same query (Sessions.read), so nothing reads them again. The query gives one flat row,
 * split here:
 *   { id: "9b1e…", userId: "3f9a…", orgId: "7c1d…", …, email: "galal@xhire.net", type: "recruiter",
 *     firstName: "Galal", lastName: null, photo: null, role: "admin", earlyAccess: 1 }
 *     → { session: { id: "9b1e…", userId: "3f9a…", orgId: "7c1d…", … },
 *         user: { id: "3f9a…", email: "galal@xhire.net", type: "recruiter", firstName: "Galal",
 *                 lastName: null, photo: null },
 *         member: { orgId: "7c1d…", role: "admin", earlyAccess: true } }
 * `member` is null for a session in no company, or in one the user has since left.
 */
export const SignedInSchema = SessionSchema.extend({
	email: UserSchema.shape.email,
	type: UserSchema.shape.type,
	firstName: UserSchema.shape.firstName,
	lastName: UserSchema.shape.lastName,
	photo: UserSchema.shape.photo,
	role: z.enum(MEMBER_ROLES).nullable(),
	earlyAccess: flagColumn.nullable(),
}).transform(({ email, type, firstName, lastName, photo, role, earlyAccess, ...session }) => ({
	session,
	user: { id: session.userId, email, type, firstName, lastName, photo } satisfies User,
	member: readMember({ orgId: session.orgId, role, earlyAccess }),
}));

/** Who is signed in on a browser, split into its parts (SignedInSchema). */
export type SignedIn = z.output<typeof SignedInSchema>;

/** The member a session's row joins in; null when it joins none (see SignedInSchema). */
function readMember({
	orgId,
	role,
	earlyAccess,
}: {
	/** The session's company; null for none. */
	orgId: OrgId | null;
	/** Their role there; null when they are not in it. */
	role: MemberRole | null;
	/** Whether it was let in from the waitlist; null when they are not in it. */
	earlyAccess: boolean | null;
}): SignedInMember | null {
	if (orgId === null || role === null || earlyAccess === null) return null;
	return { orgId, role, earlyAccess };
}
