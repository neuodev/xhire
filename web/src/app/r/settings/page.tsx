import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { Preferences } from "@/components/preferences";
import { Settings } from "@/components/settings";

/** The recruiter's settings: the platform's language and theme. */
export default async function SettingsPage() {
	await requireRecruiter();
	const t = await getTranslations("settings");
	return (
		<Settings title={t("title")}>
			<Preferences />
		</Settings>
	);
}
