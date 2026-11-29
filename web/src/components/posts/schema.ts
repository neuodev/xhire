import { LOCALES, type Locale, type RevisionId } from "@xhire/common";
import {
	MAX_DESCRIPTION_LENGTH,
	MAX_SLUG_LENGTH,
	MAX_TITLE_LENGTH,
	POST_SLUG,
	type Post,
	PostAuthorIdsSchema,
	type PostText,
	PostTextSchema,
} from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The post editor's form, checked in the browser before it saves and again by the actions
 * (server/posts.ts). An issue's message is the key of its text under admin.blog.
 */

/**
 * A post's slug, as the form takes it: PostSlugSchema's rules, with "slug.invalid" as the message.
 *   "hiring-in-egypt" → valid;  "Hiring In Egypt", "" → slug.invalid
 */
export const SlugFieldSchema = z
	.string()
	.max(MAX_SLUG_LENGTH, "slug.invalid")
	.regex(POST_SLUG, "slug.invalid");

/**
 * A post as its editor holds it: its address, its authors (user ids, in the byline's order), and
 * its text in each language it is written in.
 *   { slug: "hiring", authors: ["3f9a…"], texts: { en: { title: "Hiring", … } } } → valid
 *   { …, texts: {} } → languages.none
 */
export const PostFormSchema = z.strictObject({
	/** Its address on the blog: /blog/hiring-in-egypt. */
	slug: SlugFieldSchema,
	/** Who its byline names, by user id, in order; none leaves it without a byline. */
	authors: PostAuthorIdsSchema,
	/** Each language's text, by locale; one at least, as a post is always written in one. */
	texts: z
		.partialRecord(z.enum(LOCALES), PostTextSchema)
		.refine((texts) => Object.keys(texts).length > 0, "languages.none"),
});

/** A post as its editor holds it (PostFormSchema). */
export type PostForm = z.infer<typeof PostFormSchema>;

/**
 * What creating a post takes, from the editor's first save: its address, and the first
 * language's title and description; the rest saves right after (savePost).
 *   { slug: "hiring-in-egypt", locale: "en", title: "Hiring in Egypt", description: "" } → valid
 */
export const NewPostSchema = z.strictObject({
	/** Its address on the blog, as the form takes it. */
	slug: SlugFieldSchema,
	/** The language it is first written in. */
	locale: z.enum(LOCALES),
	/** That language's title, empty while none is typed. */
	title: z.string().max(MAX_TITLE_LENGTH),
	/** That language's description, empty while none is typed. */
	description: z.string().max(MAX_DESCRIPTION_LENGTH),
});

/** A language's text before anything is written in it: every field empty, no preview image. */
export const EMPTY_TEXT: PostText = { title: "", description: "", tags: [], image: null, body: "" };

/**
 * What the public reads of a post, as its editor shows it: the address it is at, when it is
 * public from (later than now while it is scheduled), and the version it reads.
 *   { slug: "hiring", publishAt: 1767225600000, revisionId: "9b1e…" }
 */
export type LivePost = {
	/** The address the public reads it at: /blog/hiring. */
	slug: string;
	/** When it is public from, in ms since the epoch; later than now while it is scheduled. */
	publishAt: number;
	/** The published version the public reads. */
	revisionId: RevisionId;
};

/**
 * A post's live version; null while it is unpublished.
 *   { slug: "hiring", revisionId: "9b1e…", publishAt: 1767225600000 } → the same, as a LivePost
 *   { revisionId: null, publishAt: null }                            → null
 */
export function liveOf(
	/** The post, as read. */
	post: Pick<Post, "slug" | "revisionId" | "publishAt">,
): LivePost | null {
	if (post.revisionId === null || post.publishAt === null) return null;
	return { slug: post.slug, publishAt: post.publishAt, revisionId: post.revisionId };
}

/**
 * A post, as its editor opens it: its address, its authors and each language's text, without who
 * saved each draft when.
 *   { slug: "hiring", authors: ["3f9a…"], drafts: { en: { title: "Hiring", …, updatedAt: … } }, … }
 *   → { slug: "hiring", authors: ["3f9a…"], texts: { en: { title: "Hiring", … } } }
 */
export function toPostForm(
	/** The post, as read. */
	post: Post,
): PostForm {
	/**
	 * Each language the post is written in, its draft's text alone; none for one it lacks.
	 *   drafts { en: { title: "Hiring", …, updatedBy, updatedAt } } → { en: { title: "Hiring", … } }
	 */
	const texts: Partial<Record<Locale, PostText>> = Object.fromEntries(
		LOCALES.flatMap((locale): [Locale, PostText][] => {
			const draft = post.drafts[locale];
			if (draft === undefined) return [];
			const { title, description, tags, image, body } = draft;
			return [[locale, { title, description, tags, image, body }]];
		}),
	);

	return { slug: post.slug, authors: post.authors, texts };
}
