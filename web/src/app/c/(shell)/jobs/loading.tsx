import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The open jobs while they load: the title, the filters' bar, then the list's rows. */
export default function Loading() {
	const t = useTranslations("openings");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }]}>
			<Skeleton className="h-9 w-full" />
			<RowsSkeleton />
		</PageSkeleton>
	);
}
