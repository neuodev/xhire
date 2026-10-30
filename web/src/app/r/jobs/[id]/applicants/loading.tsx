import { useTranslations } from "next-intl";

import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { ListSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the skeleton's rows, which have no ids of their own. */
const SKELETON_ROWS = ["one", "two", "three", "four", "five"];

/**
 * The applicants list while it loads, drawn as the page is: the navbar (Jobs, then the job's
 * title, not known yet), the job's tabs, then the list's group row and its lines.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<div className="flex min-h-full flex-col">
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null]} />
			<JobTabsSkeleton current="applicants" />
			<ListSkeleton rows={SKELETON_ROWS} label={t("applicants.loading")} />
		</div>
	);
}
