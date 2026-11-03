import { type BlogTokenId, BlogTokenIdSchema, newBlogTokenId, type UserId } from "@xhire/common";
import type { Selectable } from "kysely";

import { hashToken, newToken } from "@/cipher";
import { db, rowid, type Tables } from "@/db";
import {
	BLOG_TOKEN_PREFIX,
	type BlogPublisher,
	BlogPublisherSchema,
	type BlogToken,
	BlogTokenNameSchema,
	BlogTokenSchema,
} from "@/schemas/blog";

/**
 * The keys other apps publish to our blog with (blog_tokens): xsocial, or any Micropub client,
 * through web's /micropub. Management makes and revokes them in /admin/blog/tokens; a token is
 * shown once, when it is made, and only its hash is kept. Each acts as the member who made it:
 * whether they are still in management is web's to check, as Clerk knows it.
 *
 *   const { secret } = await blog.createToken({ name: "xsocial", userId })  → "xb_Lr7Wq0aP…"
 *   await blog.publisher(secret)  → { tokenId: "9b1e…", userId: "user_2Z8s…" }
 *   await blog.revokeToken({ id: "9b1e…", userId })
 *   await blog.publisher(secret)  → null
 */
export class Blog {
	/** Every token, the newest first, revoked ones too. */
	async tokens(): Promise<BlogToken[]> {
		const rows = await db
			.selectFrom("blogTokens")
			.selectAll()
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return rows.map(tokenOf);
	}

	/**
	 * Makes a token named for whose or what it is, as the member, and gives it with the token
	 * itself: the only time that is shown, as only its hash is kept.
	 *   { name: "  xsocial  ", userId: "user_2Z8s…" }
	 *   → { token: { name: "xsocial", hint: "xb_Lr7Wq0aP", … }, secret: "xb_Lr7Wq0aP…" }
	 */
	async createToken({
		name,
		userId,
	}: {
		name: string;
		userId: UserId;
	}): Promise<{ token: BlogToken; secret: string }> {
		/** The token, 46 characters after "xb_", and the 11 its hint keeps. */
		const { token: secret, hint } = newToken(BLOG_TOKEN_PREFIX);

		/** Its row, keeping only the token's SHA-256. */
		const row = await db
			.insertInto("blogTokens")
			.values({
				id: newBlogTokenId(),
				name: BlogTokenNameSchema.parse(name),
				hash: await hashToken(secret),
				hint,
				createdBy: userId,
				createdAt: Date.now(),
			})
			.returningAll()
			.executeTakeFirstOrThrow();

		return { token: tokenOf(row), secret };
	}

	/**
	 * Revokes the token, as the member, and gives it; null when there is no such token. Revoking
	 * one already revoked changes nothing: it keeps who revoked it first, and when.
	 */
	async revokeToken({
		id,
		userId,
	}: {
		id: BlogTokenId;
		userId: UserId;
	}): Promise<BlogToken | null> {
		const tokenId = BlogTokenIdSchema.parse(id);

		/** Revoked now, unless it already was. */
		await db
			.updateTable("blogTokens")
			.set({ revokedBy: userId, revokedAt: Date.now() })
			.where("id", "=", tokenId)
			.where("revokedAt", "is", null)
			.execute();

		/** The token as it stands, revoked either way; none when the id is no token's. */
		const row = await db
			.selectFrom("blogTokens")
			.selectAll()
			.where("id", "=", tokenId)
			.executeTakeFirst();
		if (row === undefined) return null;
		return tokenOf(row);
	}

	/**
	 * Whom the token acts as, noting that it was used now; null for an unknown or revoked one,
	 * which is used for nothing.
	 *   "xb_Lr7Wq0aP…" → { tokenId: "9b1e…", userId: "user_2Z8s…" }
	 *   "xb_nope", a revoked one's → null
	 */
	async publisher(token: string): Promise<BlogPublisher | null> {
		/** The token's row, found by its hash, while it works. */
		const found = await db
			.selectFrom("blogTokens")
			.select(["id", "createdBy"])
			.where("hash", "=", await hashToken(token))
			.where("revokedAt", "is", null)
			.executeTakeFirst();
		if (found === undefined) return null;

		/** When it was last used, which the list shows. */
		await db
			.updateTable("blogTokens")
			.set({ lastUsedAt: Date.now() })
			.where("id", "=", found.id)
			.execute();

		return BlogPublisherSchema.parse({ tokenId: found.id, userId: found.createdBy });
	}
}

/** A row as the list shows it: everything but its hash, which never leaves the database. */
function tokenOf({ hash: _, ...row }: Selectable<Tables["blogTokens"]>): BlogToken {
	return BlogTokenSchema.parse(row);
}
