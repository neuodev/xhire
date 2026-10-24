import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { PostEditor } from "@/components/posts/editor";
import { EMPTY_TEXT, type PostForm } from "@/components/posts/schema";
import { toLocale } from "@/i18n/config";
import { readTeam } from "@/server/team";

/**
 * How many of a random uuid's characters a new post's address ends in: 8 hex digits, 16⁸ ≈ 4.3
 * billion, so two new posts all but never start at the same one.
 *   "3f9a1b2c-…" → "post-3f9a1b2c"
 */
const SLUG_SUFFIX_LENGTH = 8;

/**
 * A new post: the editor, empty, written in the writer's language and by them, and no post yet.
 * The first save with something in it creates the post, and the page moves to the post's own
 * (see PostEditor); leaving before that leaves nothing behind. Its address starts as a random one
 * (post-3f9a1b2c), which an English title replaces as it is typed.
 */
export default async function NewPostPage() {
	const userId = await requireManagement();

	/**
	 * The post as its editor starts it: at a random address, by the writer, with an empty text in
	 * the language they read the dashboard in.
	 *   a writer reading in Arabic → { slug: "post-3f9a1b2c", authors: [them], texts: { ar: EMPTY_TEXT } }
	 */
	const locale = toLocale(await getLocale());
	const initial: PostForm = {
		slug: `post-${crypto.randomUUID().slice(0, SLUG_SUFFIX_LENGTH)}`,
		authors: [userId],
		texts: { [locale]: EMPTY_TEXT },
	};

	/**
	 * The tags the blog's posts use (which the tags' menu suggests), every post (which the @ menu
	 * links to), and who can be named its author, read at once.
	 */
	const [tags, others, team] = await Promise.all([
		models.posts.tags(),
		models.posts.list(),
		readTeam(initial.authors),
	]);

	return (
		<PostEditor
			postId={null}
			initial={initial}
			live={null}
			tags={tags}
			others={others}
			team={team}
		/>
	);
}
