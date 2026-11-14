import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { JobSkeleton } from "@/components/jobs/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job while it loads on the candidate's side: the navbar (the open jobs, then the job's title,
 * not known yet, and the button of their step on the way to applying, as wide as "Apply"), then
 * the published job's document.
 */
export default function Loading() {
	const t = useTranslations("openings");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }, null]}>
				<Skeleton className="h-6 w-24 rounded-pill" />
			</NavbarSkeleton>
			<JobSkeleton kind="published" />
		</>
	);
}
