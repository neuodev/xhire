import { useTranslations } from "next-intl";

import { JobSkeleton } from "@/components/jobs/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job while it loads on the candidate's side: the navbar (the open jobs, then the job's title,
 * not known yet), then the job's document.
 */
export default function Loading() {
	const t = useTranslations("openings");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }, null]} />
			<JobSkeleton />
		</>
	);
}
