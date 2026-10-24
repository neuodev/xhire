import { route } from "@xhire/common";
import { hasChanges, type PostSummary, postStatus } from "@xhire/db/schemas";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { inLanguage } from "@/blog/posts";
import { NewPost } from "@/components/posts/create";
import { toLocale } from "@/i18n/config";

/**
 * Every post, the last changed first, each a row linking to its editor: its title, its address,
 * where it stands, and when it was last changed. `now` is the moment the page rendered, which
 * tells a scheduled post from a public one.
 */
export function PostRows({ posts, now }: { posts: PostSummary[]; now: number }) {
	return (
		<ul className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			{posts.map((post) => (
				<PostRow key={post.id} post={post} now={now} />
			))}
		</ul>
	);
}

function PostRow({ post, now }: { post: PostSummary; now: number }) {
	const t = useTranslations("admin.blog");
	const format = useFormatter();
	return (
		<li className="border-b border-hairline transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("adminPost", { id: post.id })}
				data-track="open-post"
				className="flex items-center justify-between gap-4 px-6 py-4"
			>
				<span className="flex min-w-0 flex-col gap-1">
					<Title post={post} />
					<span className="flex flex-wrap items-center gap-2 text-body-sm text-mute">
						<code dir="ltr" className="font-mono">
							/blog/{post.slug}
						</code>
						<span aria-hidden>·</span>
						<span>
							{t("updated", {
								date: format.dateTime(post.updatedAt, {
									dateStyle: "medium",
									numberingSystem: "latn",
								}),
							})}
						</span>
					</span>
				</span>
				<span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
					<Changed show={hasChanges(post)} />
					<Status status={postStatus(post, now)} />
				</span>
			</Link>
		</li>
	);
}

/**
 * The page while the blog has no post, as Linear introduces an empty page: in the middle of the
 * space under the navbar, a narrow block of its picture, its name, what it is for, and the way
 * to start the first post, aligned to the block's start.
 */
export function EmptyBlog() {
	const t = useTranslations("admin.blog");
	return (
		<section className="flex flex-1 items-center justify-center px-8 py-16">
			<div className="flex w-full max-w-sm flex-col items-start">
				<EmptyPosts />
				<h1 className="mt-5 font-semibold text-body-lg text-ink">{t("title")}</h1>
				<p className="mt-2 text-body text-body-md">{t("intro")}</p>
				<div className="mt-5">
					<NewPost />
				</div>
			</div>
		</section>
	);
}

/**
 * Three post cards stacked, the front one with its image, title and lines of text, and a plus
 * badge at its corner, cut out of the page behind it. Drawn in the text colour on the theme's
 * own surfaces, so it suits light and dark alike. Its view is cropped to the drawing, strokes
 * included (x and y from 9.25), so its edge lines up with the text under it.
 */
function EmptyPosts() {
	return (
		<svg
			width="80"
			height="71"
			viewBox="9.25 9.25 144.5 128.5"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="text-mute"
		>
			<rect x="26" y="10" width="96" height="70" rx="8" fill="var(--hairline-soft)" opacity=".5" />
			<rect
				x="18"
				y="20"
				width="112"
				height="80"
				rx="8"
				fill="var(--hairline-soft)"
				opacity=".75"
			/>
			<rect x="10" y="32" width="128" height="90" rx="8" fill="var(--hairline-soft)" />
			<rect x="22" y="44" width="36" height="28" rx="4" opacity=".6" />
			<line x1="68" y1="50" x2="122" y2="50" strokeWidth="3" />
			<line x1="68" y1="64" x2="110" y2="64" strokeDasharray="4 5" opacity=".5" />
			<line x1="22" y1="90" x2="124" y2="90" strokeDasharray="4 5" opacity=".5" />
			<line x1="22" y1="104" x2="94" y2="104" strokeDasharray="4 5" opacity=".5" />
			<circle cx="138" cy="122" r="15" fill="var(--canvas-elevated)" />
			<path d="M138 115 v14 M131 122 h14" />
		</svg>
	);
}

/** The post's title in the admin's language, else in another it has; "Untitled" while it has none. */
function Title({ post }: { post: PostSummary }) {
	const t = useTranslations("admin.blog");
	const shown = inLanguage(post.titles, toLocale(useLocale()));
	const title = shown?.text.trim();
	if (shown === null || title === undefined || title === "")
		return <span className="truncate text-label-sm text-mute">{t("untitled")}</span>;
	return (
		<span lang={shown.locale} className="truncate text-label-sm text-ink">
			<bdi>{title}</bdi>
		</span>
	);
}

/** Where the post stands, as a pill: ink once it is public, outlined before. */
function Status({ status }: { status: "draft" | "scheduled" | "published" }) {
	const t = useTranslations("admin.blog.status");
	return (
		<span
			data-status={status}
			className="rounded-full border border-hairline px-2.5 py-0.5 text-body-sm text-body data-[status=published]:border-ink data-[status=published]:bg-primary data-[status=published]:text-on-primary"
		>
			{t(status)}
		</span>
	);
}

/** That a published post's drafts hold changes the public does not read yet. */
function Changed({ show }: { show: boolean }) {
	const t = useTranslations("admin.blog.status");
	if (!show) return null;
	return <span className="text-body-sm text-warning">{t("changed")}</span>;
}
