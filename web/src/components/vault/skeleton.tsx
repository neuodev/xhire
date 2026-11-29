import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder environment chips, which have no ids of their own. */
const CHIPS = ["production", "staging", "local"];
/** Keys for the six placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * The vault's page in its shape on its first load: the navbar with its two 24px buttons, then the
 * list, chips and all. Picking another environment later keeps the page and skeletons the list alone
 * (EntryList).
 */
export function VaultSkeleton() {
	const t = useTranslations("admin.vault");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<Skeleton className="h-3 w-36" />
				<Skeleton className="h-6 w-24 rounded-pill" />
				<Skeleton className="h-6 w-20 rounded-pill" />
			</NavbarSkeleton>
			<ListSkeleton chips={CHIPS} header={false} rows={ROWS} label={t("loading")} />
		</>
	);
}
