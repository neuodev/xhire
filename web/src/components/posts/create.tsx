import { route } from "@xhire/common";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { ButtonLink } from "@/components/common/button";

/**
 * The way to start a post: the new post page, an empty editor saving itself once something is
 * written, as a new job starts. Quiet in the navbar (`ghost`); the one call to action on the
 * empty page (`primary`).
 */
export function NewPost({ variant = "primary" }: { variant?: "primary" | "ghost" }) {
	const t = useTranslations("admin.blog");
	return (
		<ButtonLink href={route("adminNewPost")} variant={variant} track="new-post">
			<Plus className="size-4" aria-hidden />
			{t("new.title")}
		</ButtonLink>
	);
}
