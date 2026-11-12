import { BlogTokenIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { MAX_NOTE_LENGTH } from "@/schemas/vault";

/**
 * The keys other apps publish to our blog with (migrations/0036_blog_tokens.sql), through its
 * Micropub endpoint (web's /micropub): xsocial, or any Micropub client. Each acts as the member of
 * management who made it.
 */

/** What every blog token starts with, so one is told from a vault token ("xv_") at a glance. */
export const BLOG_TOKEN_PREFIX = "xb_";

/**
 * Whose or what a token is, trimmed, never empty, and as long as a vault token's name may be (the
 * two are named in the same form): "xsocial", "Galal's scripts".
 */
export const BlogTokenNameSchema = z.string().trim().min(1).max(MAX_NOTE_LENGTH);

/** A token, as /admin/blog/tokens lists it: never the token itself, which only its maker saw. */
export const BlogTokenSchema = z.strictObject({
	/** A UUID. */
	id: BlogTokenIdSchema,
	/** Whose or what it is: "xsocial". */
	name: BlogTokenNameSchema,
	/** The token's start, to tell it apart: "xb_Lr7Wq0aP". */
	hint: z.string().min(1),
	/** The member of management who made it, and whom it acts as. */
	createdBy: UserIdSchema,
	/** When it was made, in milliseconds. */
	createdAt: z.number().int(),
	/** When it last reached the blog, in milliseconds; null until it has. */
	lastUsedAt: z.number().int().nullable(),
	/** Who revoked it; null while it works. */
	revokedBy: UserIdSchema.nullable(),
	/** When it was revoked, in milliseconds; null while it works. */
	revokedAt: z.number().int().nullable(),
});

export type BlogToken = z.infer<typeof BlogTokenSchema>;

/** Whom a live token acts as, once it is recognised: its id, and the member who made it. */
export const BlogPublisherSchema = z.strictObject({
	/** The token's id. */
	tokenId: BlogTokenIdSchema,
	/** The member of management who made it. */
	userId: UserIdSchema,
});

export type BlogPublisher = z.infer<typeof BlogPublisherSchema>;
