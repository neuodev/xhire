"use client";

import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";
import { setLocale } from "@/i18n/actions";
import { type Locale, locales } from "@/i18n/config";
import { setTheme } from "@/theme/actions";
import { type Theme, themes } from "@/theme/config";

// Switching the theme and the language from the command palette, on every dashboard page, as
// the settings page does: each command calls the same server action, which sets its cookie and
// re-renders the page already switched. Renders nothing itself.
export function Preferences() {
	return (
		<>
			{themes.map((theme) => (
				<ThemeCommand key={theme} theme={theme} />
			))}
			{locales.map((locale) => (
				<LocaleCommand key={locale} locale={locale} />
			))}
		</>
	);
}

function ThemeCommand({ theme }: { theme: Theme }) {
	const t = useTranslations();
	useCommand({
		id: `theme-${theme}`,
		label: t("commands.theme", { theme: t(`settings.themes.${theme}`) }),
		run: () => setTheme(theme),
	});
	return null;
}

function LocaleCommand({ locale }: { locale: Locale }) {
	const t = useTranslations();
	useCommand({
		id: `language-${locale}`,
		label: t("commands.language", { language: t(`settings.locales.${locale}`) }),
		run: () => setLocale(locale),
	});
	return null;
}
