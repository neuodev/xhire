import { AuthSessionIdSchema, OrgIdSchema, type UserId, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/** Who a user is to us: one who applies, one who hires, or our own team, who run /admin. */
export const USER_TYPES = ["candidate", "recruiter", "staff"] as const;

export type UserType = (typeof USER_TYPES)[number];

/** The types anyone can sign up as; staff are set by hand in D1. */
export const SignUpTypeSchema = z.enum(USER_TYPES).exclude(["staff"]);

export type SignUpType = z.infer<typeof SignUpTypeSchema>;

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
 * What checking an emailed code came to: accepted, for the user it was sent to; wrong, with
 * guesses left; or expired: unknown, used, past its time, or out of guesses, so a new one is needed.
 * The fifth wrong guess is expired, not wrong.
 */
export type CodeCheck = { status: "accepted"; userId: UserId } | { status: "wrong" | "expired" };

/** A user, as read: who they are, not how they sign in. */
export const UserSchema = z.strictObject({
	id: UserIdSchema,
	email: EmailSchema,
	firstName: z.string().nullable(),
	lastName: z.string().nullable(),
	/** Their photo's key in the public bucket: "photos/3f9a…/8c2e….webp"; null for none. */
	photo: z.string().nullable(),
	type: z.enum(USER_TYPES),
});

export type User = z.infer<typeof UserSchema>;

/** A user's name, null while they have given none: sign-up does not ask for it. */
export type UserName = Pick<User, "firstName" | "lastName">;

/** A signed-in browser, as read: everything but its token's hash, which never leaves the database. */
export const SessionSchema = z.strictObject({
	id: AuthSessionIdSchema,
	userId: UserIdSchema,
	/** The organization they work in; null for a candidate, or a recruiter with none yet. */
	orgId: OrgIdSchema.nullable(),
	/** The browser and system: "Chrome on macOS". */
	device: z.string(),
	createdAt: z.number().int(),
	/** When it was last used, to the day: it is noted at most once a day. */
	lastSeenAt: z.number().int(),
	expiresAt: z.number().int(),
});

export type Session = z.infer<typeof SessionSchema>;

/**
 * Who is signed in on a browser, as read on each request: their session, and what the guards ask
 * of their user, from the same query (Sessions.read), so no guard reads the user again. The query
 * gives one flat row, split here into the two:
 *   { id: "9b1e…", userId: "3f9a…", orgId: "7c1d…", …, type: "recruiter" }
 *     → { session: { id: "9b1e…", userId: "3f9a…", orgId: "7c1d…", … },
 *         user: { id: "3f9a…", type: "recruiter" } }
 */
export const SignedInSchema = SessionSchema.extend({ type: UserSchema.shape.type }).transform(
	({ type, ...session }) => ({ session, user: { id: session.userId, type } }),
);

export type SignedIn = z.output<typeof SignedInSchema>;
