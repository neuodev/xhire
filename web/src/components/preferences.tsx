import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { SettingRow, SettingsSection } from "@/components/settings";
import { setLocale } from "@/i18n/actions";
import { type Locale, locales, toLocale } from "@/i18n/config";
import { setTheme } from "@/theme/actions";
import { THEME_COOKIE, type Theme, themes, toTheme } from "@/theme/config";

/**
 * How the platform looks to its user, recruiter, candidate or admin: its language and its theme,
 * as the settings page's Interface section. Each choice is a form posting to a server action that
 * sets its cookie, so it works before hydration and the page comes back already switched.
 */
export async function Preferences() {
	const t = await getTranslations("settings");
	const locale = toLocale(await getLocale());
	const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);

	return (
		<SettingsSection title={t("interface")}>
			<SettingRow label={t("language")} hint={t("languageHint")}>
				<Choices label={t("language")}>
					{locales.map((option) => (
						<LocaleChoice key={option} locale={option} current={option === locale} />
					))}
				</Choices>
			</SettingRow>
			<SettingRow label={t("theme")} hint={t("themeHint")}>
				<Choices label={t("theme")}>
					{themes.map((option) => (
						<ThemeChoice key={option} theme={option} current={option === theme} />
					))}
				</Choices>
			</SettingRow>
		</SettingsSection>
	);
}

/**
 * A compact segmented control, as Linear's: the options side by side in one hairline box, 24 px
 * high, the current one filled; named for screen readers by its legend.
 */
function Choices({ label, children }: { label: string; children: ReactNode }) {
	return (
		<fieldset className="flex shrink-0 gap-0.5 rounded-sm border border-hairline p-0.5">
			<legend className="sr-only">{label}</legend>
			{children}
		</fieldset>
	);
}

/** One option of a segmented control, as its form's submit button: filled while current. */
function Choice({
	track,
	current,
	lang,
	children,
}: {
	track: string;
	current: boolean;
	lang?: string;
	children: ReactNode;
}) {
	return (
		<button
			type="submit"
			data-track={track}
			aria-pressed={current}
			lang={lang}
			className="flex h-6 items-center gap-1.5 rounded-[4px] px-2 text-label-sm text-mute transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-link aria-pressed:bg-hairline aria-pressed:text-ink"
		>
			{children}
		</button>
	);
}

/** A language, named in itself (العربية, English), so it reads whichever is current. */
async function LocaleChoice({ locale, current }: { locale: Locale; current: boolean }) {
	const t = await getTranslations("settings.locales");
	return (
		<form action={setLocale.bind(null, locale)}>
			<Choice track={`language-${locale}`} current={current} lang={locale}>
				{t(locale)}
			</Choice>
		</form>
	);
}

/** Each theme's icon, before its name. */
const THEME_ICONS: Record<Theme, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };

async function ThemeChoice({ theme, current }: { theme: Theme; current: boolean }) {
	const t = await getTranslations("settings.themes");
	const Icon = THEME_ICONS[theme];
	return (
		<form action={setTheme.bind(null, theme)}>
			<Choice track={`theme-${theme}`} current={current}>
				<Icon className="size-3.5" aria-hidden />
				{t(theme)}
			</Choice>
		</form>
	);
}
