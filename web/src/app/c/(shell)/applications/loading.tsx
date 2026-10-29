import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three"];

/**
 * The candidate's applications while they load, in the page's shape: the navbar, then the
 * list's lines, with no group row, as the list has none.
 */
export default function Loading() {
	const t = useTranslations("applications");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<ListSkeleton header={false} rows={ROWS} label={t("loading")} />
		</>
	);
}
