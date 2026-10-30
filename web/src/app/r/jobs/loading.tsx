import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * The recruiter's jobs while they load, in the page's shape: the navbar with its New job button,
 * then the list's rows as a job's is (its status, role, basics and skills, its day), with no
 * group row, as the list has none.
 */
export default function Loading() {
	const t = useTranslations("dashboard");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<Skeleton className="h-7 w-28 rounded-pill" />
			</NavbarSkeleton>
			<ListSkeleton
				header={false}
				row={["icon", "name", "details", "skills", "date"]}
				rows={ROWS}
				label={t("loading")}
			/>
		</>
	);
}
