import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { JobSkeleton } from "@/components/jobs/skeleton";
import { DraftStepsSkeleton } from "@/components/jobs/steps";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A new job while it loads, drawn as the draft is: the navbar, its Publish button at the end, then
 * its document under its steps.
 */
export default function Loading() {
	const t = useTranslations("sidebar");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("jobs") }, null]}>
				<Skeleton className="h-6 w-20 rounded-pill" />
			</NavbarSkeleton>
			<JobSkeleton kind="draft" header={<DraftStepsSkeleton />} />
		</>
	);
}
