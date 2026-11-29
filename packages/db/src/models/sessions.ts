import {
	AuthSessionIdSchema,
	CODE_LIFETIME_MS,
	msOf,
	newAuthSessionId,
	type OrgId,
	safe,
	type UserId,
} from "@xhire/common";
import { sql } from "kysely";
import { z } from "zod";

import { hashToken, newToken } from "@/cipher";
import { cutPage, decodeCursor, filterAfter, type OrderKeys, sortBy } from "@/cursor";
import { batch, db } from "@/db";
import { type Session, SessionSchema, type SignedIn, SignedInSchema } from "@/schemas/auth";
import { CursorSchema, type Page } from "@/schemas/page";

/** A session token's prefix: "xs_Lr7Wq0aP…". */
const TOKEN_PREFIX = "xs_";

/** How long a session lasts unused: 30 days. */
const LIFETIME_MS = msOf("30d");

/** How often a session in use is extended: once a day at most, sparing a write per request. */
const EXTEND_EVERY_MS = msOf("1d");

/**
 * How long a reset code's session may set a new password without the old one: as long as a code
 * lasts, 10 minutes, time enough to type one.
 */
const RESET_LIFETIME_MS = CODE_LIFETIME_MS;

/** Where a page of a user's sessions ends, as its cursor keeps it. */
const SessionCursorSchema = z.strictObject({
	/** When the page's last session was last used, in ms. */
	lastSeenAt: z.number().int(),
	/** Its id, which orders sessions last used at the same ms. */
	id: AuthSessionIdSchema,
});

/** The sessions' order (OrderKeys): the most recently used first, then by id. */
const LATEST_FIRST: OrderKeys = [sql`-sessions.last_seen_at`, sql`sessions.id`];

/**
 * The signed-in browsers (sessions), each opened by its token, the session cookie's value. Only
 * the token's hash is kept, so a session is found from its cookie and never read back as one.
 *
 *   const token = await sessions.start({ userId, orgId: null, device: "Mozilla/5.0 (…) Chrome/131.0" })
 *                                    → "xs_Lr7Wq0aP…"
 *   await sessions.read(token)      → { session: { id: "9b1e…", orgId: null, … }, user: { id, type } }
 *   await sessions.read("xs_nope")  → null
 *   await sessions.end(token)       → signed out: read(token) is null from now on
 */
export class Sessions {
	/**
	 * Starts a session for the user on this browser, in their organization (null for none), and
	 * gives its token, shown only now. One a reset code starts (`reset`) is granted 10 minutes to set
	 * a new password without the old one, once (resetPassword); no other session is. Every expired
	 * session is deleted in the same batch, so the table keeps only live ones.
	 *   started at 1761500000000, reset → resetExpiresAt 1761500000000 + 600,000 = 1761500600000
	 */
	async start({
		userId,
		orgId,
		device,
		reset = false,
	}: Pick<Session, "userId" | "orgId" | "device"> & {
		/** Whether a reset code starts it, which grants it a new password. */
		reset?: boolean;
	}): Promise<string> {
		const { token } = newToken(TOKEN_PREFIX);
		const now = Date.now();
		await batch([
			db.deleteFrom("sessions").where("expiresAt", "<=", now),
			db.insertInto("sessions").values({
				id: newAuthSessionId(),
				tokenHash: await hashToken(token),
				userId,
				orgId,
				device,
				createdAt: now,
				lastSeenAt: now,
				expiresAt: now + LIFETIME_MS,
				resetExpiresAt: reset ? now + RESET_LIFETIME_MS : null,
			}),
		]);
		return token;
	}

	/**
	 * Sets the user's new password (its hash) with the session's reset grant, using it up, and ends
	 * every other session of theirs, signing out every other browser: all three in one batch, each
	 * held to the grant being live, so either all happen or none. True when they did; false, and
	 * nothing changed, for a session with no live grant: none given, past its 10 minutes, or used,
	 * as by a save sent twice at once, which only the first makes.
	 *   a reset code's session, 3 minutes on   → true; from now on → false
	 *   a reset code's session, 12 minutes on  → false
	 *   a password's session                   → false
	 */
	async resetPassword({
		id,
		userId,
		password,
	}: Pick<Session, "id" | "userId"> & {
		/** Its hash: "pbkdf2$100000$<salt>$<hash>". */
		password: string;
	}): Promise<boolean> {
		const now = Date.now();

		/** The session's grant, while it is live: what each write in the batch is held to. */
		const grant = db
			.selectFrom("sessions")
			.select("id")
			.where("id", "=", id)
			.where("userId", "=", userId)
			.where("resetExpiresAt", ">", now);

		const [, , used] = await batch([
			db
				.updateTable("users")
				.set({ password })
				.where("id", "=", userId)
				.where((eb) => eb.exists(grant)),
			db
				.deleteFrom("sessions")
				.where("userId", "=", userId)
				.where("id", "!=", id)
				.where((eb) => eb.exists(grant)),
			db
				.updateTable("sessions")
				.set({ resetExpiresAt: null })
				.where("id", "in", grant)
				.returning("id"),
		]);
		return used?.rows.at(0) !== undefined;
	}

	/**
	 * The live session the token opens, with its user and their place in the session's company
	 * joined in the same query, extended to 30 days from now when it was last extended a day ago or
	 * more; null for an unknown or expired one. A user removed from the company reads in none.
	 * Extending is a nicety: failing to write it does not fail the read.
	 *   last seen 3 hours ago                → as it was
	 *   last seen 2 days ago                 → lastSeenAt now, expiresAt now + 30 days
	 *   last seen 2 days ago, write failing  → as it was; the next request tries again
	 */
	async read(token: string): Promise<SignedIn | null> {
		const now = Date.now();

		/**
		 * The live session, its user, and their membership of its company with the company's early
		 * access, in one query; none for a wrong or expired token.
		 */
		const row = await db
			.selectFrom("sessions")
			.innerJoin("users", "users.id", "sessions.userId")
			.leftJoin("members", (join) =>
				join
					.onRef("members.orgId", "=", "sessions.orgId")
					.onRef("members.userId", "=", "sessions.userId"),
			)
			.leftJoin("organizations", "organizations.id", "members.orgId")
			.select([
				"sessions.id",
				"sessions.userId",
				"sessions.orgId",
				"sessions.device",
				"sessions.createdAt",
				"sessions.lastSeenAt",
				"sessions.expiresAt",
				"sessions.resetExpiresAt",
				"users.email",
				"users.type",
				"users.firstName",
				"users.lastName",
				"users.photo",
				"members.role",
				"organizations.earlyAccess",
			])
			.where("sessions.tokenHash", "=", await hashToken(token))
			.where("sessions.expiresAt", ">", now)
			.executeTakeFirst();
		if (row === undefined) return null;
		if (now - row.lastSeenAt < EXTEND_EVERY_MS) return SignedInSchema.parse(row);

		/**
		 * Extended to 30 days from now: seen 2 days ago at 1761500000000 → expiresAt 1761500000000 +
		 * 2,592,000,000. A failed write keeps the session as it was, so the user stays signed in.
		 */
		const extended = { lastSeenAt: now, expiresAt: now + LIFETIME_MS };
		const written = await safe(
			db.updateTable("sessions").set(extended).where("id", "=", row.id).execute(),
		);
		if (written.errored()) return SignedInSchema.parse(row);
		return SignedInSchema.parse({ ...row, ...extended });
	}

	/**
	 * A page of the user's live sessions, the most recently used first; the first page with `after`
	 * null, each next one after the cursor the last gave, as every sign-in adds one:
	 *   list({ userId, limit: 2, after: null })   → { items: [today's, yesterday's], next: "eyJs…" }
	 *   list({ userId, limit: 2, after: "eyJs…" }) → { items: [last week's], next: null }
	 */
	async list({
		userId,
		limit,
		after,
	}: {
		/** Whose sessions they are. */
		userId: UserId;
		/** The sessions a page holds. */
		limit: number;
		/** Where the page starts, the cursor the page before gave; null for the first. */
		after: string | null;
	}): Promise<Page<Session>> {
		const from =
			after === null ? null : decodeCursor(SessionCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("sessions")
			.select(SessionSchema.keyof().options)
			.where("userId", "=", userId)
			.where("expiresAt", ">", Date.now())
			/** After the cursor's session: the latest used first, so its negated time, then its id. */
			.$call((selected) => {
				if (from === null) return selected;
				return selected.where(filterAfter(LATEST_FIRST, [-from.lastSeenAt, from.id]));
			})
			.$call(sortBy(LATEST_FIRST))
			.limit(limit + 1)
			.execute();
		return cutPage({
			rows: rows.map((row) => SessionSchema.parse(row)),
			limit,
			readKeys: (session) => ({ lastSeenAt: session.lastSeenAt, id: session.id }),
		});
	}

	/**
	 * Moves one of the user's sessions into a company they belong to, switching what this browser
	 * works in; false, and nothing moved, for a company they are not in.
	 */
	async setOrg({
		id,
		userId,
		orgId,
	}: Pick<Session, "id" | "userId"> & { orgId: OrgId }): Promise<boolean> {
		const result = await db
			.updateTable("sessions")
			.set({ orgId })
			.where("id", "=", id)
			.where("userId", "=", userId)
			.where((eb) =>
				eb.exists(
					eb
						.selectFrom("members")
						.select("members.userId")
						.where("members.orgId", "=", orgId)
						.where("members.userId", "=", userId),
				),
			)
			.executeTakeFirst();
		return result.numUpdatedRows === 1n;
	}

	/** Ends the session the token opens: signing out. An unknown token ends nothing. */
	async end(token: string): Promise<void> {
		await db
			.deleteFrom("sessions")
			.where("tokenHash", "=", await hashToken(token))
			.execute();
	}

	/** Ends one of the user's sessions, signing out another browser; another user's stays. */
	async endOne({ userId, id }: Pick<Session, "userId" | "id">): Promise<void> {
		await db.deleteFrom("sessions").where("userId", "=", userId).where("id", "=", id).execute();
	}

	/** Ends every session of the user's but `id`, signing out every other browser. */
	async endOthers({ userId, id }: Pick<Session, "userId" | "id">): Promise<void> {
		await db.deleteFrom("sessions").where("userId", "=", userId).where("id", "!=", id).execute();
	}
}
