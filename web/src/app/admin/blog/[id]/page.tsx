import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { PostEditor } from "@/components/posts/editor";
import { toPostForm } from "@/components/posts/schema";
import { readTeam } from "@/server/team";

/** One post's editor; a 404 for a post that does not exist. */
export default async function AdminPostPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) notFound();
	const [post, tags, posts] = await Promise.all([
		models.posts.get(id.data),
		models.posts.tags(),
		models.posts.list(),
	]);
	if (post === null) notFound();
	const team = await readTeam(post.authors);
	return (
		<PostEditor
			postId={post.id}
			initial={toPostForm(post)}
			published={post.revisionId !== null}
			tags={tags}
			others={posts.filter((other) => other.id !== post.id)}
			team={team}
		/>
	);
}
