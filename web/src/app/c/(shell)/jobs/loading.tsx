import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the filters' placeholder chips: seniority, employment type, workplace, city, skills. */
const CHIPS = ["seniority", "employment", "workplace", "city", "skills"];

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * The open jobs while they load, in the page's shape: the navbar, the bar of filter chips, then
 * the list's lines as an opening's is (its role, basics and skills, its day; no icon), with no
 * group row, as the list has none.
 */
export default function Loading() {
	const t = useTranslations("openings");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<ListSkeleton
				chips={CHIPS}
				header={false}
				row={["name", "details", "skills", "date"]}
				rows={ROWS}
				label={t("loading")}
			/>
		</>
	);
}
