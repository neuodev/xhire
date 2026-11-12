import { LOCALES, PostIdSchema, RevisionIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * Our blog's posts (migrations/0033_posts.sql, 0035_post_authors.sql): each language's draft, its
 * authors, the revisions published from them, and the one the public reads.
 */

/** The longest slug, in characters. */
export const MAX_SLUG_LENGTH = 100;

/** The longest title, in characters. */
export const MAX_TITLE_LENGTH = 200;

/** The longest description, in characters: a couple of sentences. */
export const MAX_DESCRIPTION_LENGTH = 500;

/**
 * The longest body, in characters: a long read is some 30,000. D1 holds up to 2 MB a row, and
 * an Arabic character takes 2 bytes, so 200,000 characters stay well inside it.
 */
export const MAX_BODY_LENGTH = 200_000;

/** The most tags a post takes in one language. */
export const MAX_TAGS = 5;

/** The longest tag, in characters. */
export const MAX_TAG_LENGTH = 40;

/** The most authors a post names. */
export const MAX_AUTHORS = 10;

/**
 * A post's authors as its editor assigns them, by user id, in the order its byline names them,
 * each once.
 *   ["user_2a…", "user_9f…"] → valid;  ["user_2a…", "user_2a…"] → invalid
 */
export const PostAuthorIdsSchema = z
	.array(UserIdSchema)
	.max(MAX_AUTHORS)
	.refine((ids) => new Set(ids).size === ids.length, "Each author once");

/**
 * An author as a published version names them: by their name as it was when it was published.
 *   { id: "user_2a…", name: "Galal Adel" }
 */
export const PostAuthorSchema = z.strictObject({
	id: UserIdSchema,
	name: z.string().trim().min(1),
});

export type PostAuthor = z.infer<typeof PostAuthorSchema>;

/**
 * A post's address, xhire.net/blog/<slug>: lower-case letters and digits, in words joined by
 * single hyphens.
 *   "hiring-in-egypt", "2026-salaries" → valid
 *   "Hiring", "hiring_in_egypt", "-hiring", "hiring--egypt", "" → invalid
 */
export const POST_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A post's slug (POST_SLUG), at most MAX_SLUG_LENGTH characters. */
export const PostSlugSchema = z.string().max(MAX_SLUG_LENGTH).regex(POST_SLUG);

/**
 * A language's topics, each trimmed, once, and never empty.
 *   [" Hiring ", "Egypt"] → ["Hiring", "Egypt"];  ["Hiring", "Hiring"], [""] → invalid
 */
export const PostTagsSchema = z
	.array(z.string().trim().min(1).max(MAX_TAG_LENGTH))
	.max(MAX_TAGS)
	.refine((tags) => new Set(tags).size === tags.length, "Each tag once");

/**
 * A file uploaded for a post, by its key in the public xhire-assets bucket: under blog/, in the
 * post's folder, named by a random id, with its extension.
 *   "blog/3f9a1b2c-…/8c2e4d6f-….png" → valid;  "/blog/a.png", "logo/white/ar.png", "blog/a" → invalid
 */
export const PostAssetSchema = z.string().regex(/^blog\/[a-z0-9-]+\/[a-z0-9-]+\.[a-z0-9]+$/);

/**
 * What a language's draft holds, as the editor saves it. Any field may be empty while it is
 * written; publishing needs a title, a preview image and a body (isPublishable).
 */
export const PostTextSchema = z.strictObject({
	title: z.string().max(MAX_TITLE_LENGTH),
	/** One or two sentences under the title, in the list and in a shared link's preview. */
	description: z.string().max(MAX_DESCRIPTION_LENGTH),
	tags: PostTagsSchema,
	/**
	 * Its preview image, on its card, atop the post and in a shared link's preview; null until one
	 * is uploaded. One per language, as an image may hold text.
	 */
	image: PostAssetSchema.nullable(),
	/** The post itself, as MDX. */
	body: z.string().max(MAX_BODY_LENGTH),
});

export type PostText = z.infer<typeof PostTextSchema>;

/**
 * Whether a draft can be published: it has a title and a body, beyond spaces, and a preview
 * image.
 *   { title: "Hiring in Egypt", image: "blog/…/….png", body: "We…" } → true
 *   { title: " ", … } → false;  { image: null, … } → false
 */
export function isPublishable(text: Pick<PostText, "title" | "image" | "body">): boolean {
	return text.title.trim() !== "" && text.image !== null && text.body.trim() !== "";
}

/** A language's working copy, and who last saved it when. */
export const PostDraftSchema = z.strictObject({
	...PostTextSchema.shape,
	updatedBy: UserIdSchema,
	updatedAt: z.number().int(),
});

export type PostDraft = z.infer<typeof PostDraftSchema>;

/** A post as the editor opens it: each language it is written in, by locale. */
export const PostSchema = z.strictObject({
	id: PostIdSchema,
	slug: PostSlugSchema,
	/** The revision the public reads; null while the post is unpublished. */
	revisionId: RevisionIdSchema.nullable(),
	/**
	 * When it is public from, in ms since the epoch; later than now while it is scheduled, null
	 * while it is unpublished.
	 */
	publishAt: z.number().int().nullable(),
	/** Who its byline will name, by user id, in order; the one who started it, at first. */
	authors: PostAuthorIdsSchema,
	drafts: z.partialRecord(z.enum(LOCALES), PostDraftSchema),
	createdBy: UserIdSchema,
	createdAt: z.number().int(),
	updatedBy: UserIdSchema,
	updatedAt: z.number().int(),
});

export type Post = z.infer<typeof PostSchema>;

/** A post as /admin/blog lists it. */
export const PostSummarySchema = z.strictObject({
	id: PostIdSchema,
	slug: PostSlugSchema,
	revisionId: RevisionIdSchema.nullable(),
	publishAt: z.number().int().nullable(),
	/** Each language's draft title, by locale; empty while it has none. */
	titles: z.partialRecord(z.enum(LOCALES), z.string()),
	/** When its live revision was published; null while it is unpublished. */
	revisedAt: z.number().int().nullable(),
	/** When one of its drafts was last saved. */
	draftedAt: z.number().int(),
	updatedBy: UserIdSchema,
	updatedAt: z.number().int(),
});

export type PostSummary = z.infer<typeof PostSummarySchema>;

/**
 * Where a post stands at `now`:
 *   draft      never published, or unpublished
 *   scheduled  published, to go public at publishAt
 *   published  public
 *   { publishAt: null } → "draft";  { publishAt: now + 1 } → "scheduled";  { publishAt: now } → "published"
 */
export function postStatus(
	post: Pick<Post, "publishAt">,
	now: number,
): "draft" | "scheduled" | "published" {
	if (post.publishAt === null) return "draft";
	if (post.publishAt > now) return "scheduled";
	return "published";
}

/**
 * Whether a published post's drafts were saved after its live revision was published, so the
 * public reads an older version than the editor shows. Never for an unpublished post.
 *   { revisedAt: 1000, draftedAt: 2000 } → true;  { revisedAt: 1000, draftedAt: 1000 } → false
 */
export function hasChanges(post: Pick<PostSummary, "revisedAt" | "draftedAt">): boolean {
	return post.revisedAt !== null && post.draftedAt > post.revisedAt;
}

/** A version of the post as it was published, and the languages it holds. */
export const PostRevisionSchema = z.strictObject({
	id: RevisionIdSchema,
	postId: PostIdSchema,
	locales: z.array(z.enum(LOCALES)),
	createdBy: UserIdSchema,
	createdAt: z.number().int(),
});

export type PostRevision = z.infer<typeof PostRevisionSchema>;

/** A language of a published version: always with a title, a preview image and a body. */
export const PublishedTextSchema = z.strictObject({
	...PostTextSchema.shape,
	title: PostTextSchema.shape.title.refine((title) => title.trim() !== ""),
	image: PostAssetSchema,
	body: PostTextSchema.shape.body.refine((body) => body.trim() !== ""),
});

export type PublishedText = z.infer<typeof PublishedTextSchema>;

/**
 * A post as the public reads it: its live revision, in each language it has. It may still be
 * scheduled (publishAt later than now); the reader hides it until then.
 */
export const PublishedPostSchema = z.strictObject({
	id: PostIdSchema,
	slug: PostSlugSchema,
	publishAt: z.number().int(),
	/** When the version read was published: the post's last update. */
	revisedAt: z.number().int(),
	/** Who its byline names, in order, as they were when it was published; none before authors. */
	authors: z.array(PostAuthorSchema),
	texts: z.partialRecord(z.enum(LOCALES), PublishedTextSchema),
});

export type PublishedPost = z.infer<typeof PublishedPostSchema>;

/** A post as the public list shows it: without its bodies. */
export const PublishedSummarySchema = PublishedPostSchema.extend({
	texts: z.partialRecord(z.enum(LOCALES), PublishedTextSchema.omit({ body: true })),
});

export type PublishedSummary = z.infer<typeof PublishedSummarySchema>;
