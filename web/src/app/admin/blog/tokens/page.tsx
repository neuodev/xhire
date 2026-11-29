import { route, type UserId } from "@xhire/common";
import type { BlogToken } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { Navbar } from "@/components/navbar";
import { CreateBlogToken } from "@/components/posts/token";
import { BlogTokens, BlogTokensSummary } from "@/components/posts/tokens";
import { readTeam } from "@/server/team";

/**
 * The blog's publishing tokens, under the blog in the navbar, with the way to make one at its
 * end: the keys other apps (xsocial, any Micropub client) publish to it with, each acting as the
 * member who made it, listed across the page as Linear lists. Read on every visit.
 */
export default async function BlogTokensPage() {
	await requireManagement();
	const t = await getTranslations("admin.blog");

	/** Every token, the newest first, and who made each, by name. */
	const tokens = await models.blog.tokens();
	const team = await readTeam(makersOf(tokens));

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar
				crumbs={[{ label: t("title"), href: route("adminBlog") }, { label: t("tokens.title") }]}
			>
				<BlogTokensSummary tokens={tokens} />
				<CreateBlogToken size="sm" />
			</Navbar>
			<BlogTokens tokens={tokens} team={team} />
		</div>
	);
}

/**
 * Who made the tokens, each once, for readTeam to name the ones who have left management since:
 *   tokens by Galal, Galal, Omar → [Galal, Omar]
 */
function makersOf(
	/** The blog's tokens, each kept with who made it. */
	tokens: BlogToken[],
): UserId[] {
	return [...new Set(tokens.map(({ createdBy }) => createdBy))];
}
