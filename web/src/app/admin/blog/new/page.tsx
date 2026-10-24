import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { PostEditor } from "@/components/posts/editor";
import { EMPTY_TEXT, type PostForm } from "@/components/posts/schema";
import { toLocale } from "@/i18n/config";
import { readTeam } from "@/server/team";

/**
 * A new post: the editor, empty, written in the writer's language and by them, and no post yet.
 * The first save with something in it creates the post, and the page moves to the post's own
 * (see PostEditor); leaving before that leaves nothing behind. Its address starts as a random one
 * (post-3f9a1b2c), which an English title replaces as it is typed.
 */
export default async function NewPostPage() {
	const userId = await requireManagement();
	const locale = toLocale(await getLocale());
	const initial: PostForm = {
		slug: `post-${crypto.randomUUID().slice(0, 8)}`,
		authors: [userId],
		texts: { [locale]: EMPTY_TEXT },
	};
	const [tags, others, team] = await Promise.all([
		models.posts.tags(),
		models.posts.list(),
		readTeam(initial.authors),
	]);
	return (
		<PostEditor
			postId={null}
			initial={initial}
			published={false}
			tags={tags}
			others={others}
			team={team}
		/>
	);
}
