import { msOf, newAuthSessionId, type OrgId, safe, type UserId } from "@xhire/common";

import { hashToken, newToken } from "@/cipher";
import { batch, db } from "@/db";
import { type Session, SessionSchema, type SignedIn, SignedInSchema } from "@/schemas/auth";

/** A session token's prefix: "xs_Lr7Wq0aP…". */
const TOKEN_PREFIX = "xs_";

/** How long a session lasts unused: 30 days. */
const LIFETIME_MS = msOf("30d");

/** How often a session in use is extended: once a day at most, sparing a write per request. */
const EXTEND_EVERY_MS = msOf("1d");

/**
 * The signed-in browsers (sessions), each opened by its token, the session cookie's value. Only
 * the token's hash is kept, so a session is found from its cookie and never read back as one.
 *
 *   const token = await sessions.start({ userId, orgId: null, device: "Chrome on macOS" })
 *                                    → "xs_Lr7Wq0aP…"
 *   await sessions.read(token)      → { session: { id: "9b1e…", orgId: null, … }, user: { id, type } }
 *   await sessions.read("xs_nope")  → null
 *   await sessions.end(token)       → signed out: read(token) is null from now on
 */
export class Sessions {
	/**
	 * Starts a session for the user on this browser, in their organization (null for none), and
	 * gives its token, shown only now. Every expired session is deleted in the same batch, so the
	 * table keeps only live ones.
	 */
	async start({
		userId,
		orgId,
		device,
	}: Pick<Session, "userId" | "orgId" | "device">): Promise<string> {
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
			}),
		]);
		return token;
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

	/** The user's live sessions, the most recently used first. */
	async list(userId: UserId): Promise<Session[]> {
		const rows = await db
			.selectFrom("sessions")
			.select(SessionSchema.keyof().options)
			.where("userId", "=", userId)
			.where("expiresAt", ">", Date.now())
			.orderBy("lastSeenAt", "desc")
			.execute();
		return rows.map((row) => SessionSchema.parse(row));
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
