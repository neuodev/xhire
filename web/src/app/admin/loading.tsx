import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * The companies while they load: the navbar, then the list in its shape. Its search is hidden
 * until ⌘F asks for it, so it has no placeholder here.
 */
export default function Loading() {
	const t = useTranslations("admin.companies");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<ListSkeleton rows={ROWS} label={t("loading")} />
		</>
	);
}
