import { useTranslations } from "next-intl";

import { SettingsTabs } from "@/components/recruiters/tabs";
import { SettingsSkeleton } from "@/components/settings";

/** The recruiter's settings while they load: the page in its shape, its tabs already there. */
export default function Loading() {
	const t = useTranslations("settings");
	return <SettingsSkeleton title={t("title")} tabs={<SettingsTabs />} label={t("loading")} />;
}
