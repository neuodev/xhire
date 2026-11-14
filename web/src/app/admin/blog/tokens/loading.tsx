import { route } from "@xhire/common";
import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three"];

/**
 * The publishing tokens while they load: the navbar's crumbs and button, then the list in its
 * shape.
 */
export default function Loading() {
	const t = useTranslations("admin.blog");
	return (
		<>
			<NavbarSkeleton
				crumbs={[{ label: t("title"), href: route("adminBlog") }, { label: t("tokens.title") }]}
			>
				<Skeleton className="h-3 w-64" />
				<Skeleton className="h-6 w-28 rounded-pill" />
			</NavbarSkeleton>
			<ListSkeleton header={false} rows={ROWS} label={t("tokens.loading")} />
		</>
	);
}
