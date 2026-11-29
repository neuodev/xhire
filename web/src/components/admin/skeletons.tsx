import { useTranslations } from "next-intl";

import type { CompanyTab } from "@/components/admin/tab";
import { Properties, Property, PropertyCard } from "@/components/common/document";
import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";

/** A company's /admin tabs while they load, each in the shape of what it shows (CompanyTabSkeleton). */

/** Keys for the placeholder rows of a long list, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/** Keys for the placeholder rows of the usage, which runs shorter: a row per job and stage. */
const USAGE_ROWS = ["one", "two", "three", "four"];

/** A member's row: an icon, their name, their email, and their role at the end. */
const MEMBER_ROW = ["icon", "name", "details", "date"] as const;

/** A row of the usage: an icon, the job, the stage, how many candidates, and what they cost. */
const USAGE_ROW = ["icon", "name", "details", "date", "amount"] as const;

/** A transaction's row: an icon, what it was, its amount, and when, to the minute. */
const TRANSACTION_ROW = ["icon", "name", "details", "amount", "time"] as const;

/** The tab on its way, in its shape, under the company's navbar and chips, which stay. */
export function CompanyTabSkeleton({
	tab,
}: {
	/** The tab on its way. */
	tab: CompanyTab;
}) {
	if (tab === "usage") return <UsageSkeleton />;
	if (tab === "transactions") return <TransactionsSkeleton />;
	return <MembersSkeleton />;
}

/** The company's members while they load, beside the card of its early access, its switch on its way. */
function MembersSkeleton() {
	const t = useTranslations("admin.company");
	return (
		<div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<ListSkeleton header={false} row={MEMBER_ROW} rows={ROWS} label={t("loading")} />
			<Properties label={t("access")} beside="list">
				<PropertyCard title={t("access")}>
					<Property label={t("earlyAccess")}>
						<Skeleton className="h-5 w-7.5 rounded-pill" />
					</Property>
				</PropertyCard>
			</Properties>
		</div>
	);
}

/** What the company spent while it loads. */
function UsageSkeleton() {
	const t = useTranslations("admin.company");
	return <ListSkeleton header={false} row={USAGE_ROW} rows={USAGE_ROWS} label={t("loading")} />;
}

/** The transactions while they load, beside the card of the credit with its figures on their way. */
function TransactionsSkeleton() {
	const t = useTranslations("admin.company");
	return (
		<div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<ListSkeleton header={false} row={TRANSACTION_ROW} rows={ROWS} label={t("loading")} />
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
