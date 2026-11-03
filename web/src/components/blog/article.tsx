import { type Locale, type PostId, route } from "@xhire/common";
import { ArrowLeft, PenLine } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { readerInManagement } from "@/auth/management";
import { Body } from "@/blog/body";
import { codeLanguages } from "@/blog/code";
import { Contents } from "@/components/blog/contents";
import { Cover } from "@/components/blog/cover";
import { Byline, PostDate, ReadingTime, Tags } from "@/components/blog/meta";
import { ButtonLink } from "@/components/common/button";
import { loadAll } from "@/editor/code";
import { direction } from "@/i18n/config";
import type { BlogPost, BlogText } from "@/server/blog";

/**
 * A post, read in one of its languages (`locale`, which may not be the page's: an English
 * reader of a post written only in Arabic reads it in Arabic, right to left): the way back to
 * the list (and, for management, to its editor), its title over its preview image, then its
 * body beside its table of contents, which stays in view on wide screens and gives way to the
 * text on narrow ones.
 */
export async function Article({
	post,
	locale,
	text,
}: {
	post: BlogPost;
	locale: Locale;
	text: BlogText;
}) {
	const t = await getTranslations({ locale, namespace: "blog" });
	/** The grammars of the languages its code is in, so Body draws it highlighted. */
	await loadAll(codeLanguages(text.tree));
	return (
		<div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-12 md:py-16">
			<nav className="flex h-5 items-center justify-between gap-4">
				<Back />
				<EditPost postId={post.id} />
			</nav>
			<article lang={locale} dir={direction(locale)} className="flex flex-col gap-10">
				<Hero post={post} locale={locale} text={text} />
				<Cover image={text.image} eager className="rounded-lg border border-hairline" />
				<div className="grid grid-cols-1 gap-12 lg:grid-cols-[220px_minmax(0,1fr)]">
					<aside className="hidden lg:block">
						<div className="sticky top-24">
							<Contents headings={text.headings} label={t("contents")} />
						</div>
					</aside>
					<div className="max-w-3xl">
						<Body tree={text.tree} />
					</div>
				</div>
			</article>
		</div>
	);
}

/** Back to every post, in the page's language; its arrow points back in either direction. */
async function Back() {
	const t = await getTranslations("blog");
	return (
		<Link
			href={route("blog")}
			data-track="blog-back"
			className="flex w-fit items-center gap-2 text-body text-body-md hover:text-ink"
		>
			<ArrowLeft aria-hidden className="size-4 rtl:-scale-x-100" />
			{t("back")}
		</Link>
	);
}

/**
 * The way to the post's editor in /admin, for members of the management organization only, in
 * any role (anyone else sees nothing): a
 * small button at the end of the row the way back starts, as Linear offers it on a document. It
 * keeps to that row's height, so the page does not move for whoever sees it.
 */
async function EditPost({ postId }: { postId: PostId }) {
	if (!(await readerInManagement())) return null;
	const t = await getTranslations("blog");
	return (
		<ButtonLink
			href={route("adminPost", { id: postId })}
			variant="secondary"
			track="blog-edit"
			className="-my-1.5"
		>
			<PenLine aria-hidden className="size-3.5 text-mute" />
			{t("edit")}
		</ButtonLink>
	);
}

/**
 * A post's head: its topics, title and description, then who wrote it, when it went public and
 * its length.
 */
function Hero({ post, locale, text }: { post: BlogPost; locale: Locale; text: BlogText }) {
	return (
		<header className="flex max-w-4xl flex-col gap-4">
			<Tags tags={text.tags} />
			<h1 className="text-balance text-heading-lg text-ink md:text-display-xl">{text.title}</h1>
			<Description text={text.description} />
			<p className="flex flex-wrap items-center gap-2 text-body-md text-mute">
				<Byline authors={post.authors} locale={locale} />
				<PostDate publishAt={post.publishAt} locale={locale} />
				<span aria-hidden>·</span>
				<ReadingTime minutes={text.minutes} locale={locale} />
			</p>
		</header>
	);
}

/** A post's description, under its title, when it has one. */
function Description({ text }: { text: string }) {
	if (text.trim() === "") return null;
	return <p className="max-w-3xl text-body text-body-lg">{text}</p>;
}
