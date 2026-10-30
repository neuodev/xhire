import { useTranslations } from "next-intl";

import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { ListSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the skeleton's rows, which have no ids of their own. */
const SKELETON_ROWS = ["one", "two", "three", "four", "five"];

/**
 * The applicants list while it loads, drawn as the page is: the navbar (Jobs, then the job's
 * title, not known yet), the job's tabs with the search at their end, then the list's group row
 * and its lines as an applicant's is (their photo, name and details, the salary they ask, the day
 * they applied).
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<div className="flex min-h-full flex-col">
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null]} />
			<JobTabsSkeleton current="applicants" search />
			<ListSkeleton
				row={["avatar", "name", "details", "salary", "date"]}
				rows={SKELETON_ROWS}
				label={t("applicants.loading")}
			/>
		</div>
	);
}
