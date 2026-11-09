import { useTranslations } from "next-intl";

import { ListSkeleton } from "@/components/common/list";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four"];

/** A row of it: an icon, the job, the stage, how many candidates, and what they cost. */
const ROW = ["icon", "name", "details", "date", "amount"] as const;

/** What the company spent while it loads, under its navbar and chips, which stay (../layout.tsx). */
export default function Loading() {
	const t = useTranslations("admin.company");
	return <ListSkeleton header={false} row={ROW} rows={ROWS} label={t("loading")} />;
}
