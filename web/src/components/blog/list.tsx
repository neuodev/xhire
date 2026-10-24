import { route } from "@xhire/common";
import type { PublishedSummary } from "@xhire/db/schemas";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { inLanguage } from "@/blog/posts";
import { Cover } from "@/components/blog/cover";
import { PostDate, Tags } from "@/components/blog/meta";
import { direction, toLocale } from "@/i18n/config";

/** The blog's public posts as a grid of cards, newest first; a line saying so while there are none. */
export async function PostList({ posts }: { posts: PublishedSummary[] }) {
	const t = await getTranslations("blog");
	if (posts.length === 0) return <p className="text-body-lg text-body">{t("empty")}</p>;
	return (
		<ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
			{posts.map((post) => (
				<PostCard key={post.id} post={post} />
			))}
		</ul>
	);
}

/**
 * A post's card, DESIGN.md's feature card: its preview image, topics, title, description and
 * date, in the reader's language when the post has it, else in its own, and in that
 * language's direction. The whole card is the link.
 *
 * Hovered, it lifts the way Linear's and Vercel's cards do, quietly: its border and surface
 * brighten a step (hairline → faint, elevated → hairline-soft, which shows in the dark theme,
 * where a shadow does not), the image zooms in a little within its frame (3%, unless the reader
 * asks for less motion), and the title is underlined.
 */
async function PostCard({ post }: { post: PublishedSummary }) {
	const shown = inLanguage(post.texts, toLocale(await getLocale()));
	if (shown === null) return null;
	const { locale, text } = shown;

	return (
		<li>
			<Link
				href={route("blogPost", { slug: post.slug })}
				data-track="blog-post"
				lang={locale}
				dir={direction(locale)}
				className="group flex h-full flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated transition-[border-color,background-color,box-shadow] duration-200 hover:border-faint hover:bg-hairline-soft hover:shadow-float focus-visible:outline-2 focus-visible:outline-link focus-visible:outline-offset-2"
			>
				<div className="overflow-hidden border-hairline border-b">
					<Cover
						image={text.image}
						className="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.03]"
					/>
				</div>
				<div className="flex flex-1 flex-col gap-3 p-6">
					<Tags tags={text.tags} />
					<h2 className="text-heading-md text-ink underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-faint">
						{text.title}
					</h2>
					<Description text={text.description} />
					<p className="mt-auto pt-2 text-body-sm text-mute">
						<PostDate publishAt={post.publishAt} locale={locale} />
					</p>
				</div>
			</Link>
		</li>
	);
}

/** A card's description, when the post has one. */
function Description({ text }: { text: string }) {
	if (text.trim() === "") return null;
	return <p className="text-body text-body-md">{text}</p>;
}
