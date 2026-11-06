import { useTranslations } from "next-intl";

import { StagesSkeleton } from "@/components/applicants/list";
import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * The applicants list while it loads, drawn as the page is: the navbar (Jobs, then the job's
 * title, not known yet), the job's tabs with the display menu's button at their end, then its
 * stages.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null]} />
			<JobTabsSkeleton current="applicants">
				<Skeleton className="size-7 rounded-pill" />
			</JobTabsSkeleton>
			<StagesSkeleton />
		</div>
	);
}
