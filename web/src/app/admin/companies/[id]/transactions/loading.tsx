import { useTranslations } from "next-intl";

import { Properties, Property, PropertyCard } from "@/components/common/document";
import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/** A transaction's row: an icon, what it was, its amount, and when, to the minute. */
const ROW = ["icon", "name", "details", "amount", "time"] as const;

/**
 * The company's transactions while they load, in their shape (page.tsx): the rows, beside the card of
 * its credit with its figures on their way; its navbar and chips stay (../layout.tsx).
 */
export default function Loading() {
	const t = useTranslations("admin.company");
	return (
		<div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<ListSkeleton header={false} row={ROW} rows={ROWS} label={t("loading")} />
			<Properties label={t("credit")} beside="list">
				<PropertyCard title={t("credit")}>
					<Property label={t("available")}>
						<Skeleton className="mx-2 h-4 w-20" />
					</Property>
					<Property label={t("balance")}>
						<Skeleton className="mx-2 h-4 w-20" />
					</Property>
					<Property label={t("held")}>
						<Skeleton className="mx-2 h-4 w-20" />
					</Property>
				</PropertyCard>
			</Properties>
		</div>
	);
}
