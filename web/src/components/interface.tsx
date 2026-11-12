"use client";

import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { type Option, Select } from "@/components/common/select";
import { isLocale, type Locale, locales } from "@/i18n/config";
import { usePreferences } from "@/preferences/switch";
import { isTheme, type Theme, themes } from "@/theme/config";

/**
 * The settings page's Interface controls, as Linear sets its preferences: a select at the row's
 * end (DESIGN.md §7, Select), its current value in it, the others in its menu. Picking one shows
 * it at once and switches to it (preferences/switch.tsx): the theme on the spot, the language
 * with a notice until the page comes back in it.
 */

/**
 * The select's place at the row's end: as wide as the value it shows, as Linear's, and never
 * narrower, however long the setting's hint beside it.
 */
const SELECT_PLACE = "shrink-0";

/** The platform's language, each named in itself (العربية, English), so it reads whichever is current. */
export function LanguageSelect({ locale }: { locale: Locale }) {
	const t = useTranslations("settings");
	const options: Option[] = locales.map((each) => ({ value: each, label: t(`locales.${each}`) }));
	const { switchLocale } = usePreferences();
	const { shown, pick } = usePicked(locale, (value) => {
		if (isLocale(value)) switchLocale(value);
	});
	return (
		<Select
			value={shown}
			options={options}
			onChange={pick}
			track="choose-language"
			aria-label={t("language")}
			className={SELECT_PLACE}
		/>
	);
}

/** Each theme's icon, before its name: a screen for the system's, a sun, a moon. */
const THEME_ICONS: Record<Theme, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };

/** The platform's theme: the system's, light or dark, each with its icon. */
export function ThemeSelect({ theme }: { theme: Theme }) {
	const t = useTranslations("settings");
	const options: Option[] = themes.map((each) => ({
		value: each,
		label: t(`themes.${each}`),
		icon: THEME_ICONS[each],
	}));
	const { switchTheme } = usePreferences();
	const { shown, pick } = usePicked(theme, (value) => {
		if (isTheme(value)) switchTheme(value);
	});
	return (
		<Select
			value={shown}
			options={options}
			onChange={pick}
			track="choose-theme"
			aria-label={t("theme")}
			className={SELECT_PLACE}
		/>
	);
}

/**
 * A setting shown as picked the moment it is (`shown`), then switched by `switchTo`
 * (preferences/switch.tsx: the theme at once, the language with its notice until the page comes
 * back in it). A select's null (nothing picked) switches nothing, as each setting always holds a
 * value.
 */
function usePicked(current: string, switchTo: (value: string) => void) {
	const [shown, setShown] = useState(current);

	/** Shows the value picked, and switches to it. */
	function pick(value: string | null) {
		if (value === null || value === shown) return;
		setShown(value);
		switchTo(value);
	}

	return { shown, pick };
}
