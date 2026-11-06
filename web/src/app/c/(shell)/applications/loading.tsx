import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three"];

/**
 * The candidate's applications while they load, in the page's shape: the navbar, then a stage's
 * group row and its lines as an application's is (its status, the job, its basics, its end).
 */
export default function Loading() {
	const t = useTranslations("applications");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<ListSkeleton row={["icon", "name", "details", "date"]} rows={ROWS} label={t("loading")} />
		</>
	);
}
