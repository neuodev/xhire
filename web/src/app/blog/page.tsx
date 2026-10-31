import { route } from "@xhire/common";
import type { Metadata, ResolvingMetadata } from "next";
import { getTranslations } from "next-intl/server";

import { PostList } from "@/components/blog/list";
import { blogPosts } from "@/server/blog";

/**
 * The blog's title and description, and its feed for readers to find. A shared link keeps the
 * root layout's preview image, the logo, with the blog's own title. The tab shows the title as it
 * is, "Xhire blog", since it names Xhire already (`absolute` skips the root's "… | Xhire").
 */
export async function generateMetadata(
	_props: unknown,
	parent: ResolvingMetadata,
): Promise<Metadata> {
	const t = await getTranslations("blog");
	const title = t("metaTitle");
	const description = t("description");
	const inherited = await parent;
	return {
		title: { absolute: title },
		description,
		alternates: {
			canonical: route("blog"),
			types: { "application/rss+xml": route("blogFeed") },
		},
		openGraph: { type: "website", title, description, images: inherited.openGraph?.images },
	};
}

/** Our blog: every public post, newest first. */
export default async function BlogPage() {
	const t = await getTranslations("blog");
	const posts = await blogPosts();

	return (
		<main className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-6 py-16 md:py-24">
			<header className="flex max-w-2xl flex-col gap-3">
				<h1 className="text-display-xl text-ink">{t("title")}</h1>
				<p className="text-body text-body-lg">{t("description")}</p>
			</header>
			<PostList posts={posts} />
		</main>
	);
}
