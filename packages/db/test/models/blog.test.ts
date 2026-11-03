import { newUserId } from "@test/fixtures";
import { newBlogTokenId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Blog } from "@/models/blog";

/**
 * The blog's tokens (src/models/blog.ts): made, listed, revoked, and recognised as whom they act
 * as. Every test makes its own tokens, as the file's tests share one database.
 */

const blog = new Blog();

describe("Blog.createToken", () => {
	it("makes a token, shows it this once, and keeps only its hash", async () => {
		const userId = newUserId();
		const { token, secret } = await blog.createToken({ name: "  xsocial  ", userId });

		/** "xb_" and 43 base64url characters, its first 11 the hint. */
		expect(secret).toMatch(/^xb_[A-Za-z0-9_-]{43}$/);
		expect(token).toMatchObject({
			name: "xsocial",
			hint: secret.slice(0, 11),
			createdBy: userId,
			lastUsedAt: null,
			revokedBy: null,
			revokedAt: null,
		});
		expect(token).not.toHaveProperty("hash");

		/** What the database keeps holds none of the token. */
		const row = await db
			.selectFrom("blogTokens")
			.select("hash")
			.where("id", "=", token.id)
			.executeTakeFirstOrThrow();
		expect(row.hash).not.toContain(secret.slice(3));
	});

	it.each([
		["empty", "   "],
		["too long", "x".repeat(501)],
	])("refuses a name that is %s", async (_, name) => {
		await expect(blog.createToken({ name, userId: newUserId() })).rejects.toThrow();
	});
});

describe("Blog.tokens", () => {
	it("lists every token, the newest first, without hashes", async () => {
		const { token: first } = await blog.createToken({ name: "first", userId: newUserId() });
		const { token: second } = await blog.createToken({ name: "second", userId: newUserId() });
		const mine = (await blog.tokens()).filter(({ id }) => [first.id, second.id].includes(id));
		expect(mine).toEqual([second, first]);
	});
});

describe("Blog.revokeToken", () => {
	it("revokes the token once, keeping who revoked it first", async () => {
		const { token } = await blog.createToken({ name: "old", userId: newUserId() });
		const userId = newUserId();
		const revoked = await blog.revokeToken({ id: token.id, userId });
		expect(revoked).toMatchObject({
			id: token.id,
			revokedBy: userId,
			revokedAt: expect.any(Number),
		});
		await expect(blog.revokeToken({ id: token.id, userId: newUserId() })).resolves.toEqual(revoked);
	});

	it("gives null when there is no such token", async () => {
		const revoked = await blog.revokeToken({ id: newBlogTokenId(), userId: newUserId() });
		expect(revoked).toBeNull();
	});
});

describe("Blog.publisher", () => {
	it("gives whom a live token acts as, and notes it was used", async () => {
		const userId = newUserId();
		const { token, secret } = await blog.createToken({ name: "xsocial", userId });
		await expect(blog.publisher(secret)).resolves.toEqual({ tokenId: token.id, userId });
		const [listed] = (await blog.tokens()).filter(({ id }) => id === token.id);
		expect(listed?.lastUsedAt).toEqual(expect.any(Number));
	});

	it("gives null for an unknown token", async () => {
		await expect(blog.publisher("xb_nope")).resolves.toBeNull();
	});

	it("gives null for a revoked token, and does not note it was used", async () => {
		const { token, secret } = await blog.createToken({ name: "old", userId: newUserId() });
		await blog.revokeToken({ id: token.id, userId: newUserId() });
		await expect(blog.publisher(secret)).resolves.toBeNull();
		const [listed] = (await blog.tokens()).filter(({ id }) => id === token.id);
		expect(listed?.lastUsedAt).toBeNull();
	});
});
