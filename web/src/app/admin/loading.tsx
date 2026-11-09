import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/** A company's row: its icon, name, members, credit and the day it joined. */
const ROW = ["icon", "name", "details", "amount", "date"] as const;

/**
 * The companies while they load: the navbar with how many there are, then the list's rows in their
 * shape, with no group row. Its search is hidden until ⌘F asks for it, so it has no placeholder here.
 */
export default function Loading() {
	const t = useTranslations("admin.companies");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<Skeleton className="h-3 w-36" />
			</NavbarSkeleton>
			<ListSkeleton header={false} row={ROW} rows={ROWS} label={t("loading")} />
		</>
	);
}
