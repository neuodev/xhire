import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";

import { LanguageSelect, ThemeSelect } from "@/components/interface";
import { SettingRow, SettingsSection } from "@/components/settings";
import { toLocale } from "@/i18n/config";
import { THEME_COOKIE, toTheme } from "@/theme/config";

/**
 * How the platform looks to its user, recruiter, candidate or admin: its language and its theme,
 * as the settings page's Interface section, each a select at its row's end as Linear's
 * preferences are (components/interface.tsx). Each choice is saved by a server action setting
 * its cookie, and the page comes back already switched.
 */
export async function Preferences() {
	const t = await getTranslations("settings");
	const locale = toLocale(await getLocale());
	const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);

	return (
		<SettingsSection title={t("interface")}>
			<SettingRow label={t("language")} hint={t("languageHint")}>
				<LanguageSelect locale={locale} />
			</SettingRow>
			<SettingRow label={t("theme")} hint={t("themeHint")}>
				<ThemeSelect theme={theme} />
			</SettingRow>
		</SettingsSection>
	);
}
