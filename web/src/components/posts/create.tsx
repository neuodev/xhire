import { route } from "@xhire/common";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { ButtonLink } from "@/components/common/button";

/**
 * The way to start a post: the new post page, an empty editor saving itself once something is
 * written, as a new job starts. The blog's primary action, in its navbar and on its empty page.
 */
export function NewPost() {
	const t = useTranslations("admin.blog");
	return (
		<ButtonLink href={route("adminNewPost")} track="new-post">
			<Plus className="size-4" aria-hidden />
			{t("new.title")}
		</ButtonLink>
	);
}
