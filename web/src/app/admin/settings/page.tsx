import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { Preferences } from "@/components/preferences";
import { Sessions } from "@/components/sessions";
import { Settings } from "@/components/settings";

/** Management's settings, as on the platform's sides: the language, the theme, the browsers and the apps. */
export default async function AdminSettingsPage() {
	await requireManagement();
	const t = await getTranslations("settings");
	return (
		<Settings title={t("title")}>
			<Preferences />
			<Sessions />
		</Settings>
	);
}
