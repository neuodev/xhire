/**
 * A post's source, as Micropub's q=source gives it (https://www.w3.org/TR/micropub/#source-content):
 * one language's draft as an h-entry, in the properties a create sends, so a client can edit what
 * it wrote, or what anyone wrote in the editor. A draft, not the published version: the drafts are
 * what an update changes.
 *
 *   { "type": ["h-entry"], "lang": "en", "properties": {
 *       "name": ["Hiring in a week"], "summary": ["How we hire."], "content": ["We hire…"],
 *       "category": ["hiring"], "featured": ["https://assets.xhire.net/blog/…/….png"],
 *       "mp-slug": ["hiring-in-a-week"], "post-status": ["published"],
 *       "published": ["2026-11-02T07:00:00.000Z"], "url": ["https://xhire.net/blog/hiring-in-a-week"] } }
 */
import type { Locale } from "@xhire/common";
import type { Post, PostText } from "@xhire/db/schemas";

/** An h-entry as microformats JSON: its type, its language, and its properties, each a list. */
export type Mf2Entry = { type: ["h-entry"]; lang: Locale; properties: Record<string, unknown[]> };

/** Only some properties, as q=source answers when they are asked for by name. */
export type Mf2Properties = { properties: Record<string, unknown[]> };

/**
 * One language of a post as its source: every property, or only those asked for.
 *   ({ post, locale: "en", url, assetUrl }, [])                    → { type, lang: "en", properties: { name, … } }
 *   ({ post, locale: "en", url, assetUrl }, ["name", "category"]) → { properties: { name, category } }
 */
export function sourceOf(
	{
		post,
		locale,
		text,
		url,
		assetUrl,
	}: {
		post: Pick<Post, "slug" | "revisionId" | "publishAt">;
		locale: Locale;
		text: PostText;
		/** The post's address on the blog. */
		url: string;
		/** A file's full address, from its key in xhire-assets. */
		assetUrl(key: string): string;
	},
	asked: string[],
): Mf2Entry | Mf2Properties {
	/** Every property the post has, each a list; one it lacks (no image yet) is an empty list. */
	const properties: Record<string, unknown[]> = {
		name: [text.title],
		summary: [text.description],
		content: [text.body],
		category: text.tags,
		featured: imageOf(text, assetUrl),
		"mp-slug": [post.slug],
		"post-status": [statusOf(post)],
		published: publishedOf(post),
		url: [url],
	};

	/** Only those asked for, when some are: ["name"] → { properties: { name } }. */
	if (asked.length > 0)
		return {
			properties: Object.fromEntries(
				Object.entries(properties).filter(([name]) => asked.includes(name)),
			),
		};
	return { type: ["h-entry"], lang: locale, properties };
}

/** The preview image's address, or none: "blog/…/….png" → ["https://assets.xhire.net/blog/…/….png"]. */
function imageOf(text: PostText, assetUrl: (key: string) => string): string[] {
	if (text.image === null) return [];
	return [assetUrl(text.image)];
}

/** Published once it has a live version (a scheduled post too); a draft before. */
function statusOf(post: Pick<Post, "revisionId">): "draft" | "published" {
	if (post.revisionId === null) return "draft";
	return "published";
}

/** When it is public from, in ISO 8601; none while it is a draft: 1793602800000 → ["2026-11-02T07:00:00.000Z"]. */
function publishedOf(post: Pick<Post, "publishAt">): string[] {
	if (post.publishAt === null) return [];
	return [new Date(post.publishAt).toISOString()];
}
