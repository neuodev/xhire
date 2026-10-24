import { LOCALES, route } from "@xhire/common";
import { hasChanges, type PostSummary, postStatus } from "@xhire/db/schemas";
import { CircleCheck, CircleDashed, Clock } from "lucide-react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { inLanguage } from "@/blog/posts";
import { Empty, EmptyCards } from "@/components/common/empty";
import {
	ChipLink,
	ListBar,
	ListHeader,
	ListNone,
	ListRows,
	rowVariants,
} from "@/components/common/list";
import { Tooltip } from "@/components/common/tooltip";
import { NewPost } from "@/components/posts/create";
import { toLocale } from "@/i18n/config";

/**
 * The blog's posts in /admin/blog, as a Linear list across the page: chips filtering them by where
 * they stand, each with how many it holds, a group row saying how many are shown and in what
 * order, then one dense row per post, the last changed first, each opening its editor.
 *
 *   (All 12) (Drafts 3) (Scheduled 1) (Published 8)
 *   12 posts   The last changed first.
 *   ◌  How we hire in a week   /blog/hiring-in-a-week                  AR EN   11 Oct
 *   ✓  Hiring in Egypt          /blog/hiring-in-egypt   Unpublished changes   EN   9 Oct
 */

/** Where a post can stand, in the chips' order. */
export const POST_STATUSES = ["draft", "scheduled", "published"] as const;

/** Where a post stands, as the chips filter by it. */
export type PostStatus = (typeof POST_STATUSES)[number];

/**
 * Every post, or those of one status (`status`, null for all), under their chips and group row.
 * `now` is the moment the page rendered, which tells a scheduled post from a public one.
 */
export function PostList({
	posts,
	status,
	now,
}: {
	posts: PostSummary[];
	status: PostStatus | null;
	now: number;
}) {
	const t = useTranslations("admin.blog");

	/** The posts the chip shown holds: all of them, or those of its status. */
	const shown = posts.filter((post) => status === null || postStatus(post, now) === status);

	return (
		<section className="flex flex-col">
			<ListBar>
				<ChipLink
					href={route("adminBlog")}
					label={t("filters.all")}
					count={posts.length}
					active={status === null}
					track="filter-posts"
				/>
				{POST_STATUSES.map((each) => (
					<StatusChip key={each} status={each} posts={posts} now={now} active={status === each} />
				))}
			</ListBar>
			<ListHeader count={t("count", { count: shown.length })} detail={t("order")} />
			<Rows posts={shown} now={now} />
		</section>
	);
}

/** A status's chip: its posts' count, linking to the list of them. */
function StatusChip({
	status,
	posts,
	now,
	active,
}: {
	status: PostStatus;
	posts: PostSummary[];
	now: number;
	active: boolean;
}) {
	const t = useTranslations("admin.blog.filters");
	return (
		<ChipLink
			href={route("adminBlog", {}, { query: { status } })}
			label={t(status)}
			count={posts.filter((post) => postStatus(post, now) === status).length}
			active={active}
			track="filter-posts"
		/>
	);
}

/** The posts' rows, or a line saying the chip holds none. */
function Rows({ posts, now }: { posts: PostSummary[]; now: number }) {
	const t = useTranslations("admin.blog");
	if (posts.length === 0) return <ListNone text={t("none")} />;
	return (
		<ListRows>
			{posts.map((post) => (
				<PostRow key={post.id} post={post} now={now} />
			))}
		</ListRows>
	);
}

/**
 * A post, as one dense line linking to its editor: where it stands, as an icon; its title and
 * address; that its drafts hold changes the public does not read yet; the languages it is
 * written in; and the day it was last changed.
 */
function PostRow({ post, now }: { post: PostSummary; now: number }) {
	const format = useFormatter();
	return (
		<li>
			<Link
				href={route("adminPost", { id: post.id })}
				data-track="open-post"
				className={rowVariants()}
			>
				<StatusIcon status={postStatus(post, now)} />
				<Title post={post} />
				<span dir="ltr" className="min-w-0 flex-1 truncate text-body-sm text-faint">
					/blog/{post.slug}
				</span>
				<Changed show={hasChanges(post)} />
				<Languages post={post} />
				<span className="w-14 shrink-0 text-end text-body-sm text-mute">
					{format.dateTime(post.updatedAt, {
						day: "numeric",
						month: "short",
						numberingSystem: "latn",
					})}
				</span>
			</Link>
		</li>
	);
}

/** Each status's icon, as Linear marks an issue's: dashed for a draft, a clock, a check. */
const STATUS_ICONS = { draft: CircleDashed, scheduled: Clock, published: CircleCheck };

/** Where the post stands, as its icon, named by its tooltip. */
function StatusIcon({ status }: { status: PostStatus }) {
	const t = useTranslations("admin.blog.status");
	const Icon = STATUS_ICONS[status];
	return (
		<Tooltip content={t(status)}>
			<span
				data-status={status}
				className="flex shrink-0 text-mute data-[status=published]:text-link data-[status=scheduled]:text-warning"
			>
				<Icon className="size-4" aria-label={t(status)} />
			</span>
		</Tooltip>
	);
}

/** The post's title in the admin's language, else in another it has; "Untitled" while it has none. */
function Title({ post }: { post: PostSummary }) {
	const t = useTranslations("admin.blog");
	const shown = inLanguage(post.titles, toLocale(useLocale()));
	const title = shown?.text.trim();
	if (shown === null || title === undefined || title === "")
		return (
			<span className="max-w-[45%] shrink-0 truncate text-body-md text-mute">{t("untitled")}</span>
		);
	return (
		<span lang={shown.locale} className="max-w-[45%] shrink-0 truncate text-body-md text-ink">
			<bdi>{title}</bdi>
		</span>
	);
}

/** That a published post's drafts hold changes the public does not read yet. */
function Changed({ show }: { show: boolean }) {
	const t = useTranslations("admin.blog.status");
	if (!show) return null;
	return <span className="shrink-0 text-body-sm text-warning">{t("changed")}</span>;
}

/** The languages the post is written in, each a small tag: AR EN. */
function Languages({ post }: { post: PostSummary }) {
	return (
		<span className="flex shrink-0 gap-1">
			{LOCALES.filter((locale) => post.titles[locale] !== undefined).map((locale) => (
				<Language key={locale} locale={locale} />
			))}
		</span>
	);
}

function Language({ locale }: { locale: string }) {
	return (
		<span className="rounded-sm border border-hairline px-1.5 font-mono text-body-sm text-mute uppercase">
			{locale}
		</span>
	);
}

/** The page while the blog has no post: the blog introduced, and the way to start the first. */
export function EmptyBlog() {
	const t = useTranslations("admin.blog");
	return (
		<Empty picture={<EmptyPosts />} title={t("title")} intro={t("intro")} action={<NewPost />} />
	);
}

/** Post cards stacked (EmptyCards), the front one with its image, title and lines of text. */
function EmptyPosts() {
	return (
		<EmptyCards>
			<rect x="22" y="44" width="36" height="28" rx="4" opacity=".6" />
			<line x1="68" y1="50" x2="122" y2="50" strokeWidth="3" />
			<line x1="68" y1="64" x2="110" y2="64" strokeDasharray="4 5" opacity=".5" />
			<line x1="22" y1="90" x2="124" y2="90" strokeDasharray="4 5" opacity=".5" />
			<line x1="22" y1="104" x2="94" y2="104" strokeDasharray="4 5" opacity=".5" />
		</EmptyCards>
	);
}
