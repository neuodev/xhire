import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/** A member's row: an icon, their name, their email, and their role at the end. */
const ROW = ["icon", "name", "details", "date"] as const;

/** The company's members while they load, under its navbar and chips, which stay (layout.tsx). */
export default function Loading() {
	const t = useTranslations("admin.company");
	return <ListSkeleton header={false} row={ROW} rows={ROWS} label={t("loading")} />;
}
