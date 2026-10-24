import { useTranslations } from "next-intl";

import { JobSkeleton } from "@/components/jobs/skeleton";
import { DraftStepsSkeleton } from "@/components/jobs/steps";
import { NavbarSkeleton } from "@/components/navbar";

/** A new job while it loads, drawn as the draft is: the navbar, then its document under its steps. */
export default function Loading() {
	const t = useTranslations("sidebar");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("jobs") }, null]} />
			<JobSkeleton header={<DraftStepsSkeleton />} />
		</>
	);
}
