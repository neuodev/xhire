import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder chips, filters and rows, which have no ids of their own. */
const CHIPS = ["all", "draft", "published"];
const FILTERS = ["category", "level"];
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * Our assessments while they load: the navbar with its button, then the list in its shape, its
 * chips and its category and level selects.
 */
export default function Loading() {
	const t = useTranslations("admin.assessments");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<Skeleton className="h-8 w-36 rounded-pill" />
			</NavbarSkeleton>
			<ListSkeleton
				chips={CHIPS}
				filters={FILTERS}
				header={false}
				rows={ROWS}
				label={t("loading")}
			/>
		</>
	);
}
