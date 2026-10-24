import "server-only";

import { LOCALES, type Locale } from "@xhire/common";
import type { PublishedPost, PublishedSummary, PublishedText } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { unstable_cache } from "next/cache";
import { cache } from "react";

import { type Parsed, parse } from "@/blog/parse";
import { isPublic } from "@/blog/posts";

/**
 * The blog's public reads, cached: the database is read, and each post's MDX parsed, once per
 * version published, not once per visit. Every entry carries BLOG_TAG, which the admin's actions
 * expire (updateTag) whenever a post is published, scheduled, unpublished or deleted; the next
 * visit reads it all again. What is cached keeps scheduled posts too, with their time, as the
 * cache outlives the moment one goes public: these filter them out at each request.
 */

/** The cache tag of everything the blog's pages read. */
export const BLOG_TAG = "blog";

/** A language of a published post, read for its page: its body parsed, beside its fields. */
export type BlogText = Omit<PublishedText, "body"> & Parsed;

/** A published post, as its page shows it, in each language it has. */
export type BlogPost = Omit<PublishedPost, "texts"> & { texts: Partial<Record<Locale, BlogText>> };

const cachedPosts = unstable_cache(() => models.posts.published(), ["blog-posts"], {
	tags: [BLOG_TAG],
});

const cachedPost = unstable_cache(readPost, ["blog-post"], { tags: [BLOG_TAG] });

/** Every public post, newest first, without bodies: for the blog's list, its feed and the sitemap. */
export const blogPosts = cache(async (): Promise<PublishedSummary[]> => {
	const now = Date.now();
	return (await cachedPosts()).filter((post) => isPublic(post, now));
});

/**
 * The public post at the slug, with each body parsed; null for an unknown slug, or a post not
 * public yet. Once per request, however many parts of the page ask (its metadata, its body).
 */
export const blogPost = cache(async (slug: string): Promise<BlogPost | null> => {
	const post = await cachedPost(slug);
	if (post === null || !isPublic(post, Date.now())) return null;
	return post;
});

/**
 * The published post at the slug, its bodies parsed. A body that no longer parses (one
 * published before the rules it breaks) leaves its language out, as the page has nothing to
 * show of it; a post left with none is not found.
 */
async function readPost(slug: string): Promise<BlogPost | null> {
	const post = await models.posts.findPublished(slug);
	if (post === null) return null;
	const texts = Object.fromEntries(
		LOCALES.flatMap((locale) => {
			const text = post.texts[locale];
			if (text === undefined) return [];
			const { body, ...fields } = text;
			const parsed = parse(body).post;
			if (parsed === null) return [];
			return [[locale, { ...fields, ...parsed }]];
		}),
	);
	if (Object.keys(texts).length === 0) return null;
	return { ...post, texts };
}
