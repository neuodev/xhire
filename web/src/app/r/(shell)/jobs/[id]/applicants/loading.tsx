import { useTranslations } from "next-intl";

import { StagesSkeleton } from "@/components/applicants/list";
import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { Skeleton } from "@/components/common/skeleton";
import { Divider } from "@/components/common/views";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * The applicants list while it loads, drawn as the page is: the navbar (Jobs, then the job's
 * title, not known yet), the job's tabs with their controls at the end (the filter and display
 * buttons, then the view switch's two), then its stages.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null]} />
			<JobTabsSkeleton current="applicants">
				<Skeleton className="size-7 rounded-pill" />
				<Skeleton className="size-7 rounded-pill" />
				<Divider />
				<span className="flex gap-0.5">
					<Skeleton className="size-7 rounded-pill" />
					<Skeleton className="size-7 rounded-pill" />
				</span>
			</JobTabsSkeleton>
			<StagesSkeleton />
		</div>
	);
}
