import { LOCALES, type Locale } from "@xhire/common";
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
 */
export const PostFormSchema = z.strictObject({
	slug: SlugFieldSchema,
	authors: PostAuthorIdsSchema,
	texts: z
		.partialRecord(z.enum(LOCALES), PostTextSchema)
		.refine((texts) => Object.keys(texts).length > 0, "languages.none"),
});

export type PostForm = z.infer<typeof PostFormSchema>;

/**
 * What creating a post takes, from the editor's first save: its address, and the first
 * language's title and description; the rest saves right after (savePost).
 */
export const NewPostSchema = z.strictObject({
	slug: SlugFieldSchema,
	locale: z.enum(LOCALES),
	title: z.string().max(MAX_TITLE_LENGTH),
	description: z.string().max(MAX_DESCRIPTION_LENGTH),
});

/** A language's text before anything is written in it. */
export const EMPTY_TEXT: PostText = { title: "", description: "", tags: [], image: null, body: "" };

/** A post, as its editor opens it: its address, its authors and each language's text. */
export function toPostForm(post: Post): PostForm {
	const texts: Partial<Record<Locale, PostText>> = {};
	for (const locale of LOCALES) {
		const draft = post.drafts[locale];
		if (draft === undefined) continue;
		const { title, description, tags, image, body } = draft;
		texts[locale] = { title, description, tags, image, body };
	}
	return { slug: post.slug, authors: post.authors, texts };
}
