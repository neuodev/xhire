import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { Preferences } from "@/components/preferences";
import { Sessions } from "@/components/sessions";
import { Settings } from "@/components/settings";

/** The recruiter's settings: the platform's language and theme, and the browsers signed in. */
export default async function SettingsPage() {
	await requireRecruiter();
	const t = await getTranslations("settings");
	return (
		<Settings title={t("title")}>
			<Preferences />
			<Sessions />
		</Settings>
	);
}
