import { route } from "@xhire/common";
import { getLocale, getTranslations } from "next-intl/server";

import { type FeedItem, rss } from "@/blog/feed";
import { inLanguage } from "@/blog/posts";
import { toLocale } from "@/i18n/config";
import { blogPosts } from "@/server/blog";
import { appOrigin } from "@/server/links";

/**
 * The blog's RSS feed: every public post, newest first, each in the reader's language when it
 * has it, else in its own. A feed reader sends no cookie, so it reads in its Accept-Language, or
 * Arabic (see i18n/request.ts).
 */
export async function GET(): Promise<Response> {
	const locale = toLocale(await getLocale());
	const t = await getTranslations("blog");
	const origin = appOrigin();
	const items = (await blogPosts()).flatMap((post): FeedItem[] => {
		const shown = inLanguage(post.texts, locale);
		if (shown === null) return [];
		return [
			{
				url: route("blogPost", { slug: post.slug }, { origin }),
				title: shown.text.title,
				description: shown.text.description,
				publishedAt: post.publishAt,
			},
		];
	});

	const xml = rss({
		url: route("blog", {}, { origin }),
		self: route("blogFeed", {}, { origin }),
		title: t("metaTitle"),
		description: t("description"),
		language: locale,
		items,
	});
	return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8" } });
}
