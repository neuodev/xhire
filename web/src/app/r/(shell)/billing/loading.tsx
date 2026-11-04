import { useTranslations } from "next-intl";

import { type SectionSkeleton, SettingsSkeleton } from "@/components/settings";

/**
 * The billing page's cards while they load, in their shape: the credit's rows (available, adding
 * credit), the spending as its table (a header, a row per job's stage, the total), then a few
 * transactions.
 */
const SECTIONS: readonly SectionSkeleton[] = [
	{ id: "credit", rows: ["available", "top-up"] },
	{ id: "usage", rows: ["one", "two", "total"], shape: "table" },
	{ id: "history", rows: ["one", "two", "three", "four"] },
];

/** The billing page while it loads, as the settings pages load (SettingsSkeleton). */
export default function Loading() {
	const t = useTranslations("billing");
	return <SettingsSkeleton title={t("title")} label={t("loading")} sections={SECTIONS} />;
}
