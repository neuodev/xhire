import type { PostSummary } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { Navbar } from "@/components/navbar";
import { NewPost } from "@/components/posts/create";
import { EmptyBlog, PostRows } from "@/components/posts/list";
import { TokensLink } from "@/components/posts/tokens";

/**
 * Our blog's posts, as management writes them, with the way to its publishing tokens and to start
 * a post in the navbar: every post, the last changed first, each opening its editor; until there
 * is one, the page introduces the blog instead, in the middle of the space under the navbar. Read
 * on every visit, not from the public blog's cache.
 */
export default async function AdminBlogPage() {
	await requireManagement();
	const t = await getTranslations("admin.blog");

	/** Every post, drafts too, the last changed first. */
	const posts = await models.posts.list();

	return (
		<div className="flex min-h-full flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<TokensLink />
				<NewPost variant="ghost" />
			</Navbar>
			<Posts posts={posts} title={t("title")} />
		</div>
	);
}

/** The posts under the page's title, or the blog's introduction while there are none. */
function Posts({ posts, title }: { posts: PostSummary[]; title: string }) {
	if (posts.length === 0) return <EmptyBlog />;
	return (
		<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
			<h1 className="text-heading-lg text-ink">{title}</h1>
			<PostRows posts={posts} now={Date.now()} />
		</section>
	);
}
