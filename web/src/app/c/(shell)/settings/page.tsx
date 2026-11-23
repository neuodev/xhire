import { getTranslations } from "next-intl/server";

import { readCandidate } from "@/auth/candidate";
import { Preferences } from "@/components/preferences";
import { Sessions } from "@/components/sessions";
import { Settings } from "@/components/settings";

/**
 * The candidate's settings: the platform's language and theme, which are nothing personal and live
 * in cookies, so a signed-out visitor has them too; then, once signed in, the browsers they are
 * signed in on and the apps they connected. Their profile and CVs have their own page (see profile/page.tsx).
 */
export default async function SettingsPage() {
	await readCandidate();
	const t = await getTranslations("settings");
	return (
		<Settings title={t("title")}>
			<Preferences />
			<Sessions />
		</Settings>
	);
}
