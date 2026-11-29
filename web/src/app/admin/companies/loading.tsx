import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder chips, one per tab of a company, which have no ids of their own. */
const CHIPS = ["members", "usage", "transactions"];
/** Keys for the six placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * A company while it opens from the list, in its shape ([id]/layout.tsx): the navbar (the companies,
 * then the company's name, not known yet) with its button, its chips, then its list's rows.
 */
export default function Loading() {
	const t = useTranslations("admin");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("companies.title") }, null]}>
				<Skeleton className="h-6 w-24 rounded-pill" />
			</NavbarSkeleton>
			<ListSkeleton chips={CHIPS} header={false} rows={ROWS} label={t("company.loading")} />
		</>
	);
}
