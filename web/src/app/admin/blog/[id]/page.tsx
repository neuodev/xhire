import { PostIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";

import { requireManagement } from "@/auth/management";
import { PostEditor } from "@/components/posts/editor";
import { liveOf, toPostForm } from "@/components/posts/schema";
import { readTeam } from "@/server/team";

/**
 * One post's editor; a 404 for a post that does not exist, or an id that is not one.
 *   /admin/blog/3f9a… → the editor, with the post's drafts
 *   /admin/blog/hiring → 404
 */
export default async function AdminPostPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();

	/** The id from the address, a 404 when it is not a uuid, as no post has one. */
	const id = PostIdSchema.safeParse((await params).id);
	if (!id.success) notFound();

	/**
	 * The post, the tags the blog's posts use (which its tags' menu suggests), and every post (which
	 * its @ menu links to, this one left out below), read at once; a 404 when there is no such post.
	 */
	const [post, tags, posts] = await Promise.all([
		models.posts.get(id.data),
		models.posts.tags(),
		models.posts.list(),
	]);
	if (post === null) notFound();

	/** Who can be named its author: management, and its authors who have left it since. */
	const team = await readTeam(post.authors);

	return (
		<PostEditor
			postId={post.id}
			initial={toPostForm(post)}
			live={liveOf(post)}
			tags={tags}
			others={posts.filter((other) => other.id !== post.id)}
			team={team}
		/>
	);
}
