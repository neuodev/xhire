import { useTranslations } from "next-intl";

import { JobSkeleton } from "@/components/jobs/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job while it loads, draft or published: the navbar (Jobs, then the job's title, not known
 * yet), then its document.
 */
export default function Loading() {
	const t = useTranslations("sidebar");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("jobs") }, null]} />
			<JobSkeleton />
		</>
	);
}
