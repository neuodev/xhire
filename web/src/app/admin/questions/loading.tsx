import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder chips, one per status filter, which have no ids of their own. */
const CHIPS = ["all", "draft", "published"];
/** Keys for the placeholder selects: the difficulty's and the topic's. */
const FILTERS = ["difficulty", "topic"];
/** Keys for the six placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * Our questions while they load: the navbar with its button, then the list in its shape: its
 * chips and its difficulty and topic selects; rows of a status, the question's number, its title
 * and tags, and its difficulty; then the paging, as there are always many pages of them.
 */
export default function Loading() {
	const t = useTranslations("admin.questions");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<Skeleton className="h-6 w-36 rounded-pill" />
			</NavbarSkeleton>
			<ListSkeleton
				chips={CHIPS}
				filters={FILTERS}
				header={false}
				row={["icon", "number", "name", "details", "difficulty"]}
				rows={ROWS}
				paging
				label={t("loading")}
			/>
		</>
	);
}
