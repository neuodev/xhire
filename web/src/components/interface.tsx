"use client";

import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { type Option, Select } from "@/components/common/select";
import { setLocale } from "@/i18n/actions";
import { isLocale, type Locale, locales } from "@/i18n/config";
import { isTheme, type Theme, themes } from "@/theme/config";
import { switchTheme } from "@/theme/switch";

/**
 * The settings page's Interface controls, as Linear sets its preferences: a select at the row's
 * end (DESIGN.md §7, Select), its current value in it, the others in its menu. Picking one shows
 * it at once and saves it (a server action setting its cookie), which re-renders the page in it;
 * the select spins until the page is back. The theme also shows on the page at once
 * (theme/switch.ts); the language comes with the page.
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
	const { shown, pick, saving } = usePicked(locale, async (value) => {
		if (isLocale(value)) await setLocale(value);
	});
	return (
		<Select
			value={shown}
			options={options}
			onChange={pick}
			busy={saving}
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
	const { shown, pick, saving } = usePicked(theme, async (value) => {
		if (isTheme(value)) await switchTheme(value);
	});
	return (
		<Select
			value={shown}
			options={options}
			onChange={pick}
			busy={saving}
			track="choose-theme"
			aria-label={t("theme")}
			className={SELECT_PLACE}
		/>
	);
}

/**
 * A setting shown as picked the moment it is (`shown`), then saved by `save` in a transition,
 * `saving` until the page re-rendered with it is back. A select's null (nothing picked) saves
 * nothing, as each setting always holds a value.
 */
function usePicked(current: string, save: (value: string) => Promise<void>) {
	const [shown, setShown] = useState(current);
	const [saving, startSaving] = useTransition();

	/** Shows the value picked, and saves it. */
	function pick(value: string | null) {
		if (value === null || value === shown) return;
		setShown(value);
		startSaving(() => save(value));
	}

	return { shown, pick, saving };
}
