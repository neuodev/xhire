import { useTranslations } from "next-intl";

import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { Skeleton } from "@/components/common/skeleton";
import { JobSkeleton } from "@/components/jobs/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job while it loads, as a published one's page is: the navbar (Jobs, then the job's title, not
 * known yet, and the button closing it), its tabs on its overview, then its document. Draft or
 * published is not known until it is read, so it is drawn published, as most jobs opened from
 * the list are.
 */
export default function Loading() {
	const t = useTranslations("sidebar");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("jobs") }, null]}>
				<Skeleton className="h-7 w-24 rounded-pill" />
			</NavbarSkeleton>
			<JobTabsSkeleton current="overview" />
			<JobSkeleton kind="published" />
		</>
	);
}
