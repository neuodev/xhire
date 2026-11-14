import { route } from "@xhire/common";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { ButtonLink } from "@/components/common/button";

/**
 * The way to start a post: the new post page, an empty editor saving itself once something is
 * written, as a new job starts. The blog's primary action, in its navbar and on its empty page.
 * `size` is the button's: sm (24px) in the navbar, the app's 28px on the empty page.
 *   <NewPost size="sm" />  in the navbar;  <NewPost />  on the empty page
 */
export function NewPost({ size }: Pick<ComponentProps<typeof ButtonLink>, "size">) {
	const t = useTranslations("admin.blog");
	return (
		<ButtonLink href={route("adminNewPost")} size={size} track="new-post">
			<Plus className="size-4" aria-hidden />
			{t("new.title")}
		</ButtonLink>
	);
}
