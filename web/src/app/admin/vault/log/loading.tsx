import { route } from "@xhire/common";
import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder chips, filter and rows, which have no ids of their own. */
const CHIPS = ["all", "production", "staging", "local"];
const FILTERS = ["action"];
const ROWS = ["one", "two", "three", "four", "five", "six", "seven", "eight"];

/**
 * The access log while it loads: the navbar's crumbs, then the list in its shape: its chips and
 * its action select; rows of a mark, what was done and where from, who did it, and when, to the
 * minute.
 */
export default function Loading() {
	const t = useTranslations("admin.vault");
	return (
		<>
			<NavbarSkeleton
				crumbs={[{ label: t("title"), href: route("adminVault") }, { label: t("log.title") }]}
			/>
			<ListSkeleton
				chips={CHIPS}
				filters={FILTERS}
				row={["icon", "name", "details", "who", "time"]}
				rows={ROWS}
				label={t("log.loading")}
			/>
		</>
	);
}
