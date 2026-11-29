import type { PostSummary } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { Navbar } from "@/components/navbar";
import { NewPost } from "@/components/posts/create";
import { EmptyBlog, POST_STATUSES, PostList, type PostStatus } from "@/components/posts/list";

/**
 * Our blog's posts, as management writes them, with the way to start a post in the navbar (its
 * publishing tokens are a page of their own, under it in the sidebar): every post, as a Linear
 * list across the page, filtered by where it stands
 * (?status=draft), each opening its editor; until there is one, the page introduces the blog
 * instead, in the middle of the space under the navbar. Read on every visit, not from the public
 * blog's cache.
 */
export default async function AdminBlogPage({
	searchParams,
}: {
	/** The page's query: the status it filters by (?status=draft). */
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.blog");

	/** Every post, drafts too, the last changed first, and the status the list is filtered by. */
	const posts = await models.posts.list();
	const status = statusOf((await searchParams).status);

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<NewPost size="sm" />
			</Navbar>
			<Posts posts={posts} status={status} />
		</div>
	);
}

/**
 * The status the address filters by; null for every post, a missing or unknown one too.
 *   "draft" → "draft";  undefined, "archived", ["draft", "published"] → null
 */
function statusOf(
	/** The address's ?status=, as the query gives it. */
	asked: string | string[] | undefined,
): PostStatus | null {
	const status = z.enum(POST_STATUSES).safeParse(asked);
	if (!status.success) return null;
	return status.data;
}

/** The posts' list, or the blog's introduction while there are none. */
function Posts({
	posts,
	status,
}: {
	/** Every post, drafts too, the last changed first. */
	posts: PostSummary[];
	/** The status the list is filtered by; null for every post. */
	status: PostStatus | null;
}) {
	if (posts.length === 0) return <EmptyBlog />;
	return <PostList posts={posts} status={status} now={Date.now()} />;
}
