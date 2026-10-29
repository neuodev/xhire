import { getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { Preferences } from "@/components/preferences";
import { Settings } from "@/components/settings";

/**
 * The candidate's settings: the platform's language and theme. Their profile and CVs have their
 * own page (see profile/page.tsx); their account (email, password) is in the user menu.
 */
export default async function SettingsPage() {
	await requireCandidate();
	const t = await getTranslations("settings");
	return (
		<Settings title={t("title")}>
			<Preferences />
		</Settings>
	);
}
