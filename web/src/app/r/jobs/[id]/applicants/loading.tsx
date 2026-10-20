import { useTranslations } from "next-intl";

import { ApplicantListSkeleton } from "@/components/applicants/list";
import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { NavbarSkeleton } from "@/components/navbar";

// The applicants list while it loads, drawn as the page is: the navbar (Jobs, then the job's
// title, not known yet), the job's tabs, then the list's toolbar and table.
export default function Loading() {
	const t = useTranslations();
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null]} />
			<JobTabsSkeleton current="applicants" />
			<section role="status" className="mx-auto w-full max-w-5xl px-8 py-8">
				<span className="sr-only">{t("applicants.loading")}</span>
				<ApplicantListSkeleton />
			</section>
		</>
	);
}
