import { route } from "@xhire/common";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";

import { assetUrl, inLanguage } from "@/blog/posts";
import { Article } from "@/components/blog/article";
import { toLocale } from "@/i18n/config";
import { blogPost } from "@/server/blog";

type Props = { params: Promise<{ slug: string }> };

/**
 * The post in the reader's language, else in the one it has; null for a post not found, or not
 * public yet.
 */
async function read(slug: string) {
	const post = await blogPost(slug);
	if (post === null) return null;
	const shown = inLanguage(post.texts, toLocale(await getLocale()));
	if (shown === null) return null;
	return { post, ...shown };
}

/**
 * A post's title and description, and its preview image for a shared link, in the language it
 * is read in. A platform fetching the link sends no cookie, so its preview is in Arabic when the
 * post has it (see the root layout).
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const found = await read((await params).slug);
	if (found === null) return {};
	const { post, text } = found;
	return {
		title: text.title,
		description: text.description,
		alternates: { canonical: route("blogPost", { slug: post.slug }) },
		openGraph: {
			type: "article",
			title: text.title,
			description: text.description,
			publishedTime: isoDate(post.publishAt),
			modifiedTime: isoDate(post.revisedAt),
			tags: text.tags,
			images: [{ url: assetUrl(text.image), alt: text.title }],
		},
	};
}

/** A time in ms since the epoch, as ISO 8601. */
function isoDate(time: number): string {
	return new Date(time).toISOString();
}

/** One post; a 404 for one not found, or not public yet. */
export default async function BlogPostPage({ params }: Props) {
	const found = await read((await params).slug);
	if (found === null) notFound();

	return (
		<main>
			<Article post={found.post} locale={found.locale} text={found.text} />
		</main>
	);
}
