import { useTranslations } from "next-intl";

import { SettingsSkeleton } from "@/components/settings";

/** The recruiter's settings while they load: the page in its shape. */
export default function Loading() {
	const t = useTranslations("settings");
	return <SettingsSkeleton title={t("title")} label={t("loading")} />;
}
