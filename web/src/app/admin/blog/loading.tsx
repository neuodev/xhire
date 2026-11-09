import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder chips and rows, which have no ids of their own. */
const CHIPS = ["all", "draft", "scheduled", "published"];
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * The blog's posts while they load: the navbar with its button, then the list in its shape, chips
 * and all.
 */
export default function Loading() {
	const t = useTranslations("admin.blog");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<Skeleton className="h-8 w-28 rounded-pill" />
			</NavbarSkeleton>
			<ListSkeleton chips={CHIPS} header={false} rows={ROWS} label={t("loading")} />
		</>
	);
}
